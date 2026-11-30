"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");

const {
  createCustomerSyncJob
} = require("../../src/jobs/botclapCustomerSyncJob");

const logger = {
  info() {},
  error() {}
};

test("disabled job never connects to database", async () => {
  let connections = 0;

  const job = createCustomerSyncJob({
    isEnabled: () => false,

    connectDatabase: async () => {
      connections++;
    },

    logger
  });

  const result = await job.handler();

  assert.equal(result.enabled, false);
  assert.equal(connections, 0);
});

test("insufficient execution time prevents database access", async () => {
  let connections = 0;

  const job = createCustomerSyncJob({
    isEnabled: () => true,

    connectDatabase: async () => {
      connections++;
    },

    logger
  });

  const result = await job.handler({}, {
    getRemainingTimeInMillis: () => 5000
  });

  assert.equal(result.skipped, true);
  assert.equal(connections, 0);
});

test("enabled job invokes bounded background processor", async () => {
  let connections = 0;
  let batches = 0;

  const job = createCustomerSyncJob({
    isEnabled: () => true,

    connectDatabase: async () => {
      connections++;
    },

    processBatch: async options => {
      batches++;

      assert.equal(options.limit, 5);
      assert.equal(options.remainingTime(), 28000);

      return {
        claimed: 1,
        accepted: 1,
        unsuccessful: 0,
        paused: 0,
        lockLost: 0,
        expired: 0
      };
    },

    logger
  });

  const result = await job.handler({}, {
    getRemainingTimeInMillis: () => 28000
  });

  assert.equal(connections, 1);
  assert.equal(batches, 1);
  assert.equal(result.success, true);
  assert.equal(result.accepted, 1);
});

test("dispatch disabled after database connection prevents processing", async () => {
  let enabled = true;
  let batches = 0;

  const job = createCustomerSyncJob({
    isEnabled: () => enabled,

    connectDatabase: async () => {
      enabled = false;
    },

    processBatch: async () => {
      batches++;
    },

    logger
  });

  const result = await job.handler();

  assert.equal(result.skipped, true);
  assert.equal(batches, 0);
});

test("database failure returns sanitized error", async () => {
  const job = createCustomerSyncJob({
    isEnabled: () => true,

    connectDatabase: async () => {
      throw new Error("Private database information");
    },

    logger
  });

  await assert.rejects(
    () => job.handler(),
    { message: "CUSTOMER_SYNC_JOB_FAILED" }
  );
});

test("processor failure returns sanitized error", async () => {
  const job = createCustomerSyncJob({
    isEnabled: () => true,

    connectDatabase: async () => {},

    processBatch: async () => {
      throw new Error("Private customer information");
    },

    logger
  });

  await assert.rejects(
    () => job.handler(),
    { message: "CUSTOMER_SYNC_JOB_FAILED" }
  );
});
