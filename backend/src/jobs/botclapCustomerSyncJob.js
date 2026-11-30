"use strict";

const processor = require(
  "../services/botclapCustomerSyncProcessor"
);

function createCustomerSyncJob({
  connectDatabase,
  processBatch = processor.processBatch,
  isEnabled = () =>
    process.env.BOTCLAP_CUSTOMER_DISPATCH_ENABLED === "true",
  logger = console
} = {}) {

  async function handler(event, context = {}) {

    if (!isEnabled()) {
      return {
        success: true,
        enabled: false
      };
    }

    if (typeof connectDatabase !== "function") {
      throw new Error("DATABASE_CONNECTOR_REQUIRED");
    }

    context.callbackWaitsForEmptyEventLoop = false;

    const remainingTime =
      typeof context.getRemainingTimeInMillis === "function"
        ? () => context.getRemainingTimeInMillis()
        : () => Infinity;

    if (remainingTime() < 15000) {
      return {
        success: true,
        skipped: true,
        reason: "INSUFFICIENT_EXECUTION_TIME"
      };
    }

    try {
      await connectDatabase();

      if (!isEnabled() || remainingTime() < 12000) {
        return {
          success: true,
          skipped: true
        };
      }

      const summary = await processBatch({
        limit: 5,
        remainingTime
      });

      logger.info("BotClap customer sync completed", {
        claimed: summary.claimed,
        accepted: summary.accepted,
        unsuccessful: summary.unsuccessful,
        paused: summary.paused,
        lockLost: summary.lockLost,
        expired: summary.expired
      });

      return {
        success: true,
        ...summary
      };

    } catch {
      logger.error("BotClap customer sync job failed");

      throw new Error("CUSTOMER_SYNC_JOB_FAILED");
    }
  }

  return { handler };
}

module.exports = {
  createCustomerSyncJob
};
