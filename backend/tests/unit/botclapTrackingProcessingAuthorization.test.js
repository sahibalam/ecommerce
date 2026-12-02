"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");

const {
  PURPOSE,
  getTrackingApproval,
  sameTrackingApproval
} = require(
  "../../src/services/botclapTrackingProcessingAuthorization"
);

const now = Date.parse("2026-12-02T10:00:00Z");

const input = {
  integrationId: "a".repeat(24),
  clientId: "b".repeat(24),
  wabaId: "123456789"
};

const env = {
  BOTCLAP_TRACKING_ENABLED: "true",
  BOTCLAP_TRACKING_PROCESSING_APPROVED: "true",
  BOTCLAP_TRACKING_APPROVED_PURPOSE: PURPOSE,
  BOTCLAP_TRACKING_INTEGRATION_ID: input.integrationId,
  BOTCLAP_TRACKING_CLIENT_ID: input.clientId,
  BOTCLAP_TRACKING_WABA_ID: input.wabaId,
  BOTCLAP_TRACKING_APPROVED_INTEGRATION_ID: input.integrationId,
  BOTCLAP_TRACKING_APPROVED_CLIENT_ID: input.clientId,
  BOTCLAP_TRACKING_APPROVED_WABA_ID: input.wabaId,
  BOTCLAP_TRACKING_PROCESSING_APPROVED_AT:
    "2026-12-01T10:00:00Z",
  BOTCLAP_TRACKING_PROCESSING_EXPIRES_AT:
    "2026-12-03T10:00:00Z",
  BOTCLAP_TRACKING_POLICY_VERSION: "test-v1",
  BOTCLAP_TRACKING_APPROVAL_REFERENCE: "TEST-APPROVAL",
  BOTCLAP_TRACKING_APPROVED_REVISION: "1",
  BOTCLAP_TRACKING_APPROVED_KEY_SHA256: "c".repeat(64)
};

function approval(overrides = {}, request = input, clock = now) {
  return getTrackingApproval(
    request,
    { ...env, ...overrides },
    clock
  );
}

test("valid tracking approval produces immutable snapshot", () => {
  const result = approval();

  assert.ok(result);
  assert.equal(result.purpose, PURPOSE);
  assert.equal(result.integrationId, input.integrationId);
  assert.equal(result.revision, "1");
  assert.ok(Object.isFrozen(result));
});

for (const key of Object.keys(env)) {
  test("missing " + key + " fails closed", () => {
    assert.equal(approval({ [key]: undefined }), null);
  });
}

const invalidCases = [
  ["BOTCLAP_TRACKING_ENABLED", "false"],
  ["BOTCLAP_TRACKING_PROCESSING_APPROVED", "false"],
  ["BOTCLAP_TRACKING_PROCESSING_APPROVED", "TRUE"],
  ["BOTCLAP_TRACKING_APPROVED_PURPOSE", "marketing"],
  ["BOTCLAP_TRACKING_APPROVED_PURPOSE", "service_provider_processing"],
  ["BOTCLAP_TRACKING_APPROVED_INTEGRATION_ID", "d".repeat(24)],
  ["BOTCLAP_TRACKING_APPROVED_CLIENT_ID", "d".repeat(24)],
  ["BOTCLAP_TRACKING_APPROVED_WABA_ID", "987654321"],
  ["BOTCLAP_TRACKING_INTEGRATION_ID", "d".repeat(24)],
  ["BOTCLAP_TRACKING_CLIENT_ID", "d".repeat(24)],
  ["BOTCLAP_TRACKING_WABA_ID", "987654321"],
  ["BOTCLAP_TRACKING_PROCESSING_APPROVED_AT", "invalid"],
  ["BOTCLAP_TRACKING_PROCESSING_APPROVED_AT", "2026-12-03T00:00:00Z"],
  ["BOTCLAP_TRACKING_PROCESSING_APPROVED_AT", "2026-02-30T00:00:00Z"],
  ["BOTCLAP_TRACKING_PROCESSING_EXPIRES_AT", "invalid"],
  ["BOTCLAP_TRACKING_PROCESSING_EXPIRES_AT", "2026-12-02T10:00:00Z"],
  ["BOTCLAP_TRACKING_PROCESSING_EXPIRES_AT", "2026-12-01T00:00:00Z"],
  ["BOTCLAP_TRACKING_POLICY_VERSION", "   "],
  ["BOTCLAP_TRACKING_POLICY_VERSION", "a".repeat(201)],
  ["BOTCLAP_TRACKING_APPROVAL_REFERENCE", ""],
  ["BOTCLAP_TRACKING_APPROVAL_REFERENCE", "test\ninvalid"],
  ["BOTCLAP_TRACKING_APPROVED_REVISION", "-1"],
  ["BOTCLAP_TRACKING_APPROVED_REVISION", "01"],
  ["BOTCLAP_TRACKING_APPROVED_REVISION", "9007199254740992"],
  ["BOTCLAP_TRACKING_APPROVED_KEY_SHA256", "invalid"]
];

invalidCases.forEach(([key, value], index) => {
  test("invalid approval configuration " + index + ": " + key, () => {
    assert.equal(approval({ [key]: value }), null);
  });
});

test("invalid tenant identity fails closed", () => {
  assert.equal(approval({}, null), null);

  assert.equal(approval({}, {
    ...input,
    integrationId: "invalid"
  }), null);
});

test("invalid clock fails closed", () => {
  assert.equal(approval({}, input, NaN), null);
});

test("identical approval snapshots match", () => {
  assert.equal(
    sameTrackingApproval(approval(), approval()),
    true
  );
});

test("missing approval snapshots do not match", () => {
  assert.equal(sameTrackingApproval(approval(), null), false);
  assert.equal(sameTrackingApproval(null, null), false);
});

for (const key of [
  "BOTCLAP_TRACKING_POLICY_VERSION",
  "BOTCLAP_TRACKING_APPROVAL_REFERENCE",
  "BOTCLAP_TRACKING_APPROVED_REVISION",
  "BOTCLAP_TRACKING_APPROVED_KEY_SHA256",
  "BOTCLAP_TRACKING_PROCESSING_EXPIRES_AT"
]) {
  test("changed approval snapshot detected: " + key, () => {
    const value =
      key.endsWith("REVISION") ? "2" :
      key.endsWith("SHA256") ? "d".repeat(64) :
      key.endsWith("EXPIRES_AT") ? "2026-12-04T10:00:00Z" :
      "changed";

    const changed = approval({ [key]: value });

    assert.ok(changed);

    assert.equal(
      sameTrackingApproval(approval(), changed),
      false
    );
  });
}
