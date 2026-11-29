const Product = require("../models/Product");

const {
  findImageRetentionReason
} = require("./orderImageRetentionService");

const Upload =
  require("../models/ProductImageUpload");

const Cleanup =
  require("../models/ProductImageCleanup");

const storage =
  require("./storageService");

const {
  getStorageConfig
} = require("../config/storage");

const {
  withCatalogTransaction
} = require("./catalogTransaction");

const DAY = 86400000;

const RECOVERY_GRACE_MS = 10 * 60 * 1000;

function retryDelay(attempts) {
  const exponent = Math.min(
    10,
    Math.max(0, attempts - 1)
  );

  return Math.min(
    60 * 60 * 1000,
    30000 * (2 ** exponent)
  );
}

function validateLimit(limit) {
  if (
    !Number.isSafeInteger(limit) ||
    limit < 1 ||
    limit > 100
  ) {
    throw new Error("Invalid recovery batch size");
  }

  return limit;
}

function validFinalKey(record) {
  return (
    /^[a-f0-9]{24}$/.test(String(record.productId)) &&
    /^[a-f0-9]{24}$/.test(String(record.imageId)) &&
    record.key ===
      `products/${record.productId}/${record.imageId}.webp`
  );
}

function validPendingKey(record) {
  return (
    /^[a-f0-9]{24}$/.test(String(record.productId)) &&
    /^[a-f0-9]{24}$/.test(String(record.imageId)) &&
    record.pendingKey ===
      `uploads/pending/${record.productId}/${record.imageId}`
  );
}

function eligibleUploadFilter(now = new Date()) {
  const cutoff = new Date(
    now.getTime() - RECOVERY_GRACE_MS
  );

  return {
    expiresAt: { $lte: cutoff },

    $or: [
      { status: "pending" },
      {
        status: "failed",
        cleanupRequired: true
      },
      {
        status: "completed",
        cleanupRequired: true
      }
    ]
  };
}

async function recoverUpload(uploadId) {
  const record = await withCatalogTransaction(
    async session => {
      const upload = await Upload.findOne({
        _id: uploadId,
        ...eligibleUploadFilter()
      }).session(session);

      if (!upload) return null;

      if (!validPendingKey(upload)) {
        throw new Error("Invalid pending storage reference");
      }

      if (upload.status === "pending") {
        upload.status = "failed";
        upload.failureCode = "UPLOAD_EXPIRED";
      }

      upload.cleanupRequired = true;
      upload.purgeAt = null;

      await upload.save({ session });

      return upload.toObject();
    }
  );

  if (!record) {
    return { status: "skipped" };
  }

  // Never delete a permanent object from this path.
  // Processing uploads are deliberately excluded.
  await storage.deleteStorageObject(
    record.pendingKey
  );

  const result = await Upload.updateOne(
    {
      _id: record._id,
      status: record.status,
      cleanupRequired: true
    },
    {
      $set: {
        cleanupRequired: false,
        purgeAt: new Date(Date.now() + 7 * DAY)
      }
    }
  );

  return {
    status: result.modifiedCount
      ? "completed"
      : "skipped"
  };
}

async function processCleanupJob(jobId) {
  const job = await withCatalogTransaction(
    async session => {
      const current = await Cleanup.findOne({
        _id: jobId,
        status: "pending",
        nextAttemptAt: { $lte: new Date() }
      }).session(session);

      if (!current) return null;

      if (!validFinalKey(current)) {
        throw new Error("Invalid permanent storage reference");
      }

      const referenced = await Product.exists({
        "images.key": current.key
      }).session(session);

      const activeWriter = await Upload.exists({
        finalKey: current.key,
        status: {
          $in: ["pending", "processing"]
        }
      }).session(session);

      current.attempts += 1;

      if (referenced || activeWriter) {
        current.lastError = referenced
          ? "IMAGE_STILL_REFERENCED"
          : "IMAGE_WRITER_ACTIVE";

        current.nextAttemptAt = new Date(
          Date.now() + retryDelay(current.attempts)
        );

        await current.save({ session });

        return { blocked: true };
      }

      // Protect historical images under the same catalog
      // transaction lock used by checkout and payment.
      const retentionReason =
        await findImageRetentionReason(
          current.key,
          session
        );

      if (retentionReason === "IMAGE_RETAINED_FOR_ORDER") {
        const now = new Date();

        // Cleanup is resolved without deleting the object.
        // A purchased image is retained indefinitely
        // by this application cleanup policy.
        current.status = "completed";
        current.completedAt = now;
        current.lastError = retentionReason;
        current.purgeAt = new Date(
          now.getTime() + 7 * DAY
        );

        await current.save({ session });

        return { retained: true };
      }

      if (retentionReason === "IMAGE_RESERVED_FOR_CHECKOUT") {
        current.lastError = retentionReason;

        current.nextAttemptAt = new Date(
          Date.now() + retryDelay(current.attempts)
        );

        await current.save({ session });

        return { blocked: true };
      }

      // Temporary claim prevents concurrent workers
      // from immediately processing the same job.
      current.nextAttemptAt = new Date(
        Date.now() + RECOVERY_GRACE_MS
      );

      current.lastError = "";

      await current.save({ session });

      return current.toObject();
    }
  );

  if (!job) return { status: "skipped" };

  if (job.retained) {
    return { status: "retained" };
  }

  if (job.blocked) {
    return { status: "blocked" };
  }

  const claimFilter = {
    _id: job._id,
    status: "pending",
    attempts: job.attempts
  };

  try {
    // Image keys are unique and must never be reused.
    // No S3 network call inside a DB transaction.
    await storage.deleteStorageObject(job.key);

    const now = new Date();

    const result = await Cleanup.updateOne(
      claimFilter,
      {
        $set: {
          status: "completed",
          completedAt: now,
          lastError: "",
          purgeAt: new Date(
            now.getTime() + 7 * DAY
          )
        }
      }
    );

    return {
      status: result.modifiedCount
        ? "completed"
        : "skipped"
    };
  } catch (error) {
    await Cleanup.updateOne(
      claimFilter,
      {
        $set: {
          lastError: String(
            error.name || "StorageError"
          ).slice(0, 100),

          nextAttemptAt: new Date(
            Date.now() + retryDelay(job.attempts)
          )
        }
      }
    );

    return { status: "retry" };
  }
}

async function runRecovery({
  limit = 20,
  dryRun = true
} = {}) {
  validateLimit(limit);

  if (typeof dryRun !== "boolean") {
    throw new Error("Invalid dry-run setting");
  }

  if (!getStorageConfig().enabled) {
    throw new Error("Image storage is disabled");
  }

  const now = new Date();

  const uploads = await Upload.find(
    eligibleUploadFilter(now)
  )
    .select("_id")
    .sort({ expiresAt: 1, _id: 1 })
    .limit(limit)
    .lean();

  const jobs = await Cleanup.find({
    status: "pending",
    nextAttemptAt: { $lte: now }
  })
    .select("_id")
    .sort({ nextAttemptAt: 1, _id: 1 })
    .limit(limit)
    .lean();

  const interrupted = await Upload.countDocuments({
    status: "processing",

    processingStartedAt: {
      $lte: new Date(
        now.getTime() - RECOVERY_GRACE_MS
      )
    }
  });

  const summary = {
    dryRun,
    uploadCandidates: uploads.length,
    deletionCandidates: jobs.length,
    processingNeedsReview: interrupted,
    completed: 0,
    skipped: 0,
    blocked: 0,
    retained: 0,
    retry: 0,
    errors: 0
  };

  if (dryRun) return summary;

  for (const [records, operation] of [
    [uploads, recoverUpload],
    [jobs, processCleanupJob]
  ]) {
    for (const record of records) {
      try {
        const result = await operation(record._id);

        summary[result.status] += 1;
      } catch (error) {
        summary.errors += 1;

        console.error(
          "Image recovery deferred:",
          error.name
        );
      }
    }
  }

  return summary;
}

module.exports = {
  RECOVERY_GRACE_MS,
  retryDelay,
  validateLimit,
  validFinalKey,
  validPendingKey,
  eligibleUploadFilter,
  recoverUpload,
  processCleanupJob,
  runRecovery
};
