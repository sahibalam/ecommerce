"use strict";

const crypto = require("node:crypto");

const Outbox = require("../models/BotClapEventOutbox");

const {
  MAX_ATTEMPTS,
  LOCK_MS,
  createEvent,
  featureAllowed
} = require("./botclapEventPolicy");

function createOutboxService({
  EventModel = Outbox
} = {}) {

  async function enqueue(
    input,
    { settings, session } = {}
  ) {
    const event = createEvent(input);

    if (
      !featureAllowed(settings, event.eventType) ||
      settings.revision !== event.integrationRevision
    ) {
      return {
        queued: false,
        reason: "FEATURE_DISABLED"
      };
    }

    const result = await EventModel.updateOne(
      { _id: event._id },
      {
        $setOnInsert: {
          ...event,
          status: "pending",
          attempts: 0,
          nextAttemptAt: new Date()
        }
      },
      {
        upsert: true,
        runValidators: true,
        timestamps: false,
        ...(session ? { session } : {})
      }
    );

    return {
      queued: result.upsertedCount === 1,
      eventId: event._id
    };
  }

  async function claimNext(now = new Date()) {
    const token = crypto.randomUUID();

    const event = await EventModel.findOneAndUpdate(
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
          lockToken: token,
          lockedUntil: new Date(
            now.getTime() + LOCK_MS
          )
        },
        $inc: { attempts: 1 }
      },
      {
        sort: {
          nextAttemptAt: 1,
          _id: 1
        },
        returnDocument: "after",
        runValidators: true
      }
    ).lean();

    return event
      ? { ...event, lockToken: token }
      : null;
  }

  async function complete(event, values) {
    const result = await EventModel.updateOne(
      {
        _id: event._id,
        status: "processing",
        lockToken: event.lockToken,
        lockedUntil: { $gt: new Date() }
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

    return result.matchedCount === 1;
  }

  async function expireExhausted(now = new Date()) {
    const result = await EventModel.updateMany(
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
    claimNext,
    complete,
    expireExhausted
  };
}

module.exports = {
  ...createOutboxService(),
  createOutboxService
};
