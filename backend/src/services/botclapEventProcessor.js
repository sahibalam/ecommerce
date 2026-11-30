"use strict";

const outbox = require("./botclapEventOutboxService");
const dispatcher = require("./botclapEventDispatchService");

const {
  failureUpdate
} = require("./botclapEventPolicy");

function createProcessor({
  queue = outbox,
  transport = dispatcher,
  isEnabled = () =>
    process.env.BOTCLAP_EVENT_DISPATCH_ENABLED === "true",
  now = Date.now
} = {}) {

  async function processBatch({
    limit = 5,
    budgetMs = 20000,
    remainingTime
  } = {}) {

    if (
      !Number.isSafeInteger(limit) ||
      limit < 1 ||
      limit > 20 ||
      !Number.isSafeInteger(budgetMs) ||
      budgetMs < 1000 ||
      budgetMs > 20000
    ) {
      throw new Error("Invalid processor configuration");
    }

    const summary = {
      enabled: false,
      claimed: 0,
      accepted: 0,
      retry: 0,
      failed: 0,
      cancelled: 0,
      lockLost: 0,
      expired: 0,
      errors: 0
    };

    if (!isEnabled()) {
      return summary;
    }

    summary.enabled = true;

    const startedAt = now();

    function timeAvailable() {
      const local = budgetMs - (now() - startedAt);

      const external =
        typeof remainingTime === "function"
          ? remainingTime()
          : Infinity;

      return Math.min(local, external);
    }

    if (timeAvailable() < 12000) {
      return summary;
    }

    summary.expired = await queue.expireExhausted(
      new Date(now())
    );

    for (let index = 0; index < limit; index++) {

      if (
        !isEnabled() ||
        timeAvailable() < 12000
      ) {
        break;
      }

      const event = await queue.claimNext(
        new Date(now())
      );

      if (!event) break;

      summary.claimed++;

      let result;

      try {
        result = await transport.dispatch(event);

      } catch {
        result = {
          accepted: false,
          retryable: true,
          code: "PROCESSOR_DISPATCH_ERROR"
        };
      }

      const completedAt = new Date(now());

      let values;

      if (result?.accepted === true) {
        values = {
          status: "accepted",
          acceptedAt: completedAt,
          finishedAt: completedAt,
          nextAttemptAt: null,
          lastErrorCode: null
        };

      } else if (result?.cancelled === true) {
        values = {
          status: "cancelled",
          finishedAt: completedAt,
          nextAttemptAt: null,
          lastErrorCode:
            "INTEGRATION_CHANGED_OR_DISABLED"
        };

      } else {
        values = failureUpdate(
          event.attempts,
          result || {
            retryable: true,
            code: "INVALID_DISPATCH_RESULT"
          },
          completedAt
        );
      }

      try {
        const completed = await queue.complete(
          event,
          values
        );

        if (!completed) {
          summary.lockLost++;
          continue;
        }

        summary[values.status]++;

      } catch {
        // Do not send again immediately.
        // The existing lease will expire and allow recovery.
        summary.errors++;
        break;
      }
    }

    return summary;
  }

  return { processBatch };
}

module.exports = {
  ...createProcessor(),
  createProcessor
};
