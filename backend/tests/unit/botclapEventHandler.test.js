"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");

const {
  createEventJob
} = require("../../src/jobs/botclapEventJob");

const logger = {
  info() {},
  error() {}
};

test("disabled event scheduler performs no database work", async () => {
  const handler = createEventJob({
    isEnabled: () => false,
    connectDatabase: async () => {
      throw Error("UNEXPECTED_DATABASE_ACCESS");
    },
    processor: async () => {
      throw Error("UNEXPECTED_DISPATCH");
    },
    logger
  });

  const result = await handler({}, {});

  assert.equal(result.enabled, false);
  assert.equal(result.reason, "DISPATCH_DISABLED");
});

test("enabled scheduler executes existing event processor", async () => {
  let connected = false;
  let calls = 0;

  const handler = createEventJob({
    isEnabled: () => true,

    connectDatabase: async () => {
      connected = true;
    },

    processor: async options => {
      assert.equal(connected, true);
      assert.equal(options.limit, 5);
      assert.equal(options.budgetMs, 20000);

      calls++;

      return {
        enabled: true,
        claimed: 1,
        accepted: 1
      };
    },

    logger
  });

  const result = await handler({}, {
    getRemainingTimeInMillis: () => 28000
  });

  assert.equal(calls, 1);
  assert.equal(result.accepted, 1);
});

test("insufficient time prevents event dispatch", async () => {
  const handler = createEventJob({
    isEnabled: () => true,

    connectDatabase: async () => {
      throw Error("UNEXPECTED_DATABASE_ACCESS");
    },

    logger
  });

  const result = await handler({}, {
    getRemainingTimeInMillis: () => 1000
  });

  assert.equal(
    result.reason,
    "INSUFFICIENT_EXECUTION_TIME"
  );
});
