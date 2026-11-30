"use strict";

const {
  createHash,
  randomUUID
} = require("node:crypto");

const Job = require("../models/BotClapCustomerSyncJob");

const MAX_ATTEMPTS = 6;
const LOCK_MS = 60000;

function createJobId(input) {
  if (
    !["registered", "guest"].includes(input.customerType) ||
    typeof input.referenceId !== "string" ||
    input.referenceId.length !== 24 ||
    !/^[a-f0-9]{24}$/.test(input.referenceId) ||
    !Number.isSafeInteger(input.integrationRevision) ||
    input.integrationRevision < 0
  ) {
    throw new Error("INVALID_CUSTOMER_SYNC_JOB");
  }

  return createHash("sha256")
    .update(JSON.stringify([
      "beauty-ecommerce",
      "customer-sync-v1",
      input.customerType,
      input.referenceId,
      input.integrationRevision
    ]))
    .digest("hex");
}

function createQueue({ JobModel = Job } = {}) {

  async function enqueue(input, { settings } = {}) {
    const id = createJobId(input);

    if (
      settings?.enabled !== true ||
      settings?.customerSyncEnabled !== true ||
      settings?.contactsWriteAllowed !== true ||
      settings?.connectionStatus !== "connected" ||
      settings?.revision !== input.integrationRevision
    ) {
      return {
        queued: false,
        reason: "CUSTOMER_SYNC_DISABLED"
      };
    }

    const now = new Date();

    const result = await JobModel.updateOne(
      { _id: id },
      {
        $setOnInsert: {
          _id: id,
          customerType: input.customerType,
          referenceId: input.referenceId,
          integrationRevision: input.integrationRevision,
          status: "pending",
          refreshRequested: false,
          attempts: 0,
          nextAttemptAt: now,
          createdAt: now,
          updatedAt: now
        }
      },
      {
        upsert: true,
        runValidators: true,
        timestamps: false
      }
    );

    return {
      queued: result.upsertedCount === 1,
      jobId: id
    };
  }

  async function requestRefresh(input, { settings } = {}) {
    const id = createJobId(input);

    if (
      input.customerType !== "registered" ||
      settings?.enabled !== true ||
      settings?.customerSyncEnabled !== true ||
      settings?.contactsWriteAllowed !== true ||
      settings?.connectionStatus !== "connected" ||
      settings?.revision !== input.integrationRevision
    ) {
      return {
        queued: false,
        reason: "CUSTOMER_SYNC_DISABLED"
      };
    }

    const initial = await enqueue(input, { settings });

    if (initial.queued) return initial;

    const now = new Date();

    // Atomically preserve refresh requests.
    const result = await JobModel.updateOne(
      {
        _id: id,
        status: {
          $in: ["pending", "retry", "processing", "accepted"]
        }
      },
      [
        {
          $set: {
            status: {
              $cond: [
                { $eq: ["$status", "accepted"] },
                "pending",
                "$status"
              ]
            },
            refreshRequested: {
              $eq: ["$status", "processing"]
            },
            attempts: {
              $cond: [
                { $eq: ["$status", "accepted"] },
                0,
                "$attempts"
              ]
            },
            nextAttemptAt: {
              $cond: [
                { $eq: ["$status", "accepted"] },
                now,
                "$nextAttemptAt"
              ]
            },
            finishedAt: {
              $cond: [
                { $eq: ["$status", "accepted"] },
                null,
                "$finishedAt"
              ]
            },
            lastErrorCode: {
              $cond: [
                { $eq: ["$status", "accepted"] },
                null,
                "$lastErrorCode"
              ]
            },
            updatedAt: now
          }
        }
      ],
      {
        updatePipeline: true,
        timestamps: false
      }
    );

    return {
      queued: result.matchedCount === 1,
      jobId: id
    };
  }

  async function claimNext(now = new Date()) {
    const token = randomUUID();

    const job = await JobModel.findOneAndUpdate(
      {
        attempts: { $lt: MAX_ATTEMPTS },

        $or: [
          {
            status: { $in: ["pending", "retry"] },
            nextAttemptAt: { $lte: now }
          },
          {
            status: "processing",
            lockedUntil: { $lte: now }
          }
        ]
      },
      {
        $set: {
          status: "processing",
          refreshRequested: false,
          lockToken: token,
          lockedUntil: new Date(now.getTime() + LOCK_MS)
        },
        $inc: { attempts: 1 }
      },
      {
        sort: { nextAttemptAt: 1, _id: 1 },
        returnDocument: "after",
        runValidators: true
      }
    ).lean();

    return job
      ? { ...job, lockToken: token }
      : null;
  }

  function lockFilter(job) {
    if (!job?.lockToken) {
      throw new Error("CUSTOMER_SYNC_LOCK_REQUIRED");
    }

    return {
      _id: job._id,
      status: "processing",
      lockToken: job.lockToken,
      lockedUntil: { $gt: new Date() }
    };
  }

  async function complete(job, outcome) {
    const now = new Date();

    const code =
      typeof outcome.code === "string" &&
      /^[A-Z0-9_]{1,80}$/.test(outcome.code)
        ? outcome.code
        : "CUSTOMER_SYNC_FAILED";

    let values;

    if (outcome.accepted === true) {
      values = {
        status: "accepted",
        finishedAt: now,
        nextAttemptAt: null,
        lastErrorCode: null
      };

    } else if (outcome.cancelled === true) {
      values = {
        status: "cancelled",
        finishedAt: now,
        nextAttemptAt: null,
        lastErrorCode: code
      };

    } else if (
      outcome.retryable === true &&
      job.attempts < MAX_ATTEMPTS
    ) {
      const delay = Math.min(
        3600000,
        30000 * 2 ** Math.max(0, job.attempts - 1)
      );

      values = {
        status: "retry",
        finishedAt: null,
        nextAttemptAt: new Date(now.getTime() + delay),
        lastErrorCode: code
      };

    } else {
      values = {
        status: "failed",
        finishedAt: now,
        nextAttemptAt: null,
        lastErrorCode: code
      };
    }

    if (outcome.accepted === true) {
      const refreshed = await JobModel.updateOne(
        {
          ...lockFilter(job),
          refreshRequested: true
        },
        {
          $set: {
            status: "pending",
            attempts: 0,
            refreshRequested: false,
            nextAttemptAt: now,
            finishedAt: null,
            lastErrorCode: null,
            lockToken: null,
            lockedUntil: null
          }
        },
        { runValidators: true }
      );

      if (refreshed.matchedCount === 1) return true;
    }

    const result = await JobModel.updateOne(
      {
        ...lockFilter(job),
        ...(outcome.accepted === true
          ? { refreshRequested: { $ne: true } }
          : {})
      },
      {
        $set: {
          ...values,
          lockToken: null,
          lockedUntil: null
        }
      },
      { runValidators: true }
    );

    if (result.matchedCount === 1) return true;

    // A refresh may have arrived during completion.

    if (outcome.accepted === true) {
      const lateRefresh = await JobModel.updateOne(
        {
          ...lockFilter(job),
          refreshRequested: true
        },
        {
          $set: {
            status: "pending",
            attempts: 0,
            refreshRequested: false,
            nextAttemptAt: now,
            finishedAt: null,
            lastErrorCode: null,
            lockToken: null,
            lockedUntil: null
          }
        },
        { runValidators: true }
      );

      return lateRefresh.matchedCount === 1;
    }

    return false;
  }

  async function release(job) {
    const result = await JobModel.updateOne(
      lockFilter(job),
      {
        $set: {
          status: "retry",
          nextAttemptAt: new Date(Date.now() + 30000),
          lockToken: null,
          lockedUntil: null
        },
        $inc: { attempts: -1 }
      },
      { runValidators: true }
    );

    return result.matchedCount === 1;
  }

  async function expireExhausted(now = new Date()) {
    const result = await JobModel.updateMany(
      {
        status: "processing",
        attempts: { $gte: MAX_ATTEMPTS },
        lockedUntil: { $lte: now }
      },
      {
        $set: {
          status: "failed",
          lastErrorCode: "ATTEMPTS_EXHAUSTED",
          finishedAt: now,
          nextAttemptAt: null,
          lockToken: null,
          lockedUntil: null
        }
      }
    );

    return result.modifiedCount;
  }

  return {
    enqueue,
    requestRefresh,
    claimNext,
    complete,
    release,
    expireExhausted
  };
}

module.exports = {
  ...createQueue(),
  createQueue,
  createJobId
};
