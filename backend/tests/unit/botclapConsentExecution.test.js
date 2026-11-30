"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");

const {
  createBatchService
} = require("../../src/services/botclapConsentBatchService");

const revision = "4:" + "a".repeat(64);

const settings = {
  integrationRevision: revision,
  credential: {}
};

const customer = {
  _id: "a".repeat(24),
  consentSyncPending: true,
  consentSyncIntegrationRevision: revision,
  consentSyncRevision:
    "12345678-1234-1234-1234-123456789012",
  communicationConsent: {
    crmConsent: true,
    marketingConsent: false,
    marketingConsentUpdatedAt: new Date()
  }
};

function setup({
  response = { accepted: true, acknowledged: true },
  current = settings,
  enabled = true
} = {}) {
  let calls = 0;

  const service = createBatchService({
    isEnabled: () => enabled,

    CustomerModel: {
      find(filter) {
        assert.equal(filter.consentSyncPending, true);
        assert.equal(
          filter.consentSyncIntegrationRevision,
          revision
        );

        return {
          select() { return this; },
          sort() { return this; },
          limit() { return this; },
          maxTimeMS() { return this; },
          async lean() { return [customer]; }
        };
      }
    },

    deliver: async (record, config) => {
      calls++;

      assert.equal(record._id, customer._id);
      assert.equal(config.integrationRevision, revision);

      return response;
    }
  });

  return {
    calls: () => calls,

    run: (extra = {}) => service.processBatch({
      settings,
      expectedRevision: revision,
      loadSettings: async () => current,
      deadline: Date.now() + 20000,
      ...extra
    })
  };
}

test("enabled batch delivers and acknowledges withdrawal", async () => {
  const mock = setup();
  const result = await mock.run();

  assert.equal(result.examined, 1);
  assert.equal(result.acknowledged, 1);
  assert.equal(result.pending, 0);
  assert.equal(mock.calls(), 1);
});

test("failed delivery remains pending for retry", async () => {
  const mock = setup({
    response: { accepted: false }
  });

  const first = await mock.run();
  const second = await mock.run();

  assert.equal(first.pending, 1);
  assert.equal(second.pending, 1);
  assert.equal(first.acknowledged, 0);
  assert.equal(mock.calls(), 2);
});

test("stale acknowledgement remains pending", async () => {
  const mock = setup({
    response: {
      accepted: true,
      acknowledged: false
    }
  });

  const result = await mock.run();

  assert.equal(result.pending, 1);
  assert.equal(result.acknowledged, 0);
});

test("changed integration prevents delivery", async () => {
  const mock = setup({
    current: {
      ...settings,
      integrationRevision: "different"
    }
  });

  const result = await mock.run();

  assert.equal(result.code, "INTEGRATION_CHANGED");
  assert.equal(mock.calls(), 0);
});

test("missing integration prevents delivery", async () => {
  const mock = setup({ current: null });
  const result = await mock.run();

  assert.equal(result.code, "INTEGRATION_CHANGED");
  assert.equal(mock.calls(), 0);
});

test("insufficient execution time prevents delivery", async () => {
  const mock = setup();

  await mock.run({
    deadline: Date.now() + 1000
  });

  assert.equal(mock.calls(), 0);
});

test("disabled batch prevents delivery", async () => {
  const mock = setup({ enabled: false });
  const result = await mock.run();

  assert.equal(result.enabled, false);
  assert.equal(mock.calls(), 0);
});
