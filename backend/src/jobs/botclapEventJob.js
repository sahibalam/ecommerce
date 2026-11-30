"use strict";

const {
  processBatch
} = require("../services/botclapEventProcessor");

function createEventJob({
  connectDatabase,
  processor = processBatch,
  isEnabled = () =>
    process.env.BOTCLAP_EVENT_DISPATCH_ENABLED === "true",
  logger = console
} = {}) {

  return async function handler(event, context = {}) {

    if (!isEnabled()) {
      return {
        enabled: false,
        reason: "DISPATCH_DISABLED"
      };
    }

    if (typeof connectDatabase !== "function") {
      throw new Error("Database connector required");
    }

    context.callbackWaitsForEmptyEventLoop = false;

    const remainingTime =
      typeof context.getRemainingTimeInMillis === "function"
        ? () => context.getRemainingTimeInMillis()
        : undefined;

    if (
      remainingTime &&
      remainingTime() < 12000
    ) {
      return {
        enabled: true,
        reason: "INSUFFICIENT_EXECUTION_TIME"
      };
    }

    try {
      await connectDatabase();

      const summary = await processor({
        limit: 5,
        budgetMs: 20000,
        remainingTime
      });

      logger.info(JSON.stringify({
        component: "botclap-event-job",
        ...summary
      }));

      return summary;

    } catch {
      logger.error(JSON.stringify({
        component: "botclap-event-job",
        code: "EVENT_JOB_FAILED"
      }));

      throw new Error("EVENT_JOB_FAILED");
    }
  };
}

module.exports = { createEventJob };
