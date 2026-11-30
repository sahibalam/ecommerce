"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");

const {
  createBatchService
} = require(
  "../../src/services/botclapConsentBatchService"
);

const {
  createConsentDeliveryService
} = require(
  "../../src/services/botclapConsentDeliveryService"
);

test("disabled batch never accesses database", async () => {

  const service = createBatchService({
    CustomerModel: {
      find() {
        throw new Error("UNEXPECTED_DATABASE_ACCESS");
      }
    },
    isEnabled: () => false
  });

  const result = await service.processBatch();

  assert.equal(result.enabled, false);
  assert.equal(result.examined, 0);
});

test("batch without integration binding is blocked", async () => {

  const service = createBatchService({
    CustomerModel: {
      find() {
        throw new Error("UNEXPECTED_DATABASE_ACCESS");
      }
    },
    isEnabled: () => true
  });

  const result = await service.processBatch();

  assert.equal(
    result.code,
    "INTEGRATION_BINDING_REQUIRED"
  );
});

test("withdrawal cannot be delivered to another revision", async () => {

  const service = createConsentDeliveryService({
    isEnabled: () => true,
    fetchImpl() {
      throw new Error("UNEXPECTED_NETWORK_REQUEST");
    }
  });

  const result = await service.deliver(
    {
      _id: "a".repeat(24),
      consentSyncPending: true,
      consentSyncRevision:
        "12345678-1234-1234-1234-123456789012",
      consentSyncIntegrationRevision: "original",
      communicationConsent: {
        crmConsent: false,
        marketingConsent: false
      }
    },
    {
      integrationRevision: "different",
      credential: {}
    }
  );

  assert.equal(result.accepted, false);

  assert.equal(
    result.code,
    "INTEGRATION_BINDING_REQUIRED"
  );
});
