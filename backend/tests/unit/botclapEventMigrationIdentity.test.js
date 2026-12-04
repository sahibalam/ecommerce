"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");

const {
  createMigrationIdentity,
  buildMigrationPayload
} = require(
  "../../src/services/botclapEventMigrationIdentity"
);

const scope = {
  clientId: "a".repeat(24),
  integrationId: "b".repeat(24)
};

const event = {
  eventType: "order.shipped",
  entityId: "c".repeat(24),
  occurrence: "initial",
  occurredAt: "2026-01-01T00:00:00.000Z"
};

const ids = createMigrationIdentity(scope, event);

const stored = {
  ...event,
  _id: ids.legacyEventId
};

test("existing V1 hash remains unchanged", () => {
  const expected = crypto
    .createHash("sha256")
    .update(JSON.stringify([
      "beauty-ecommerce",
      "v1",
      event.eventType,
      event.entityId,
      event.occurrence
    ]))
    .digest("hex");

  assert.equal(ids.legacyEventId, expected);
});

test("V2 matches BotClap universal hash contract", () => {
  const expected = crypto
    .createHash("sha256")
    .update(JSON.stringify([
      "botclap-universal-event",
      "v2",
      scope.clientId,
      scope.integrationId,
      event.eventType,
      event.entityId,
      event.occurrence
    ]))
    .digest("hex");

  assert.equal(ids.universalEventId, expected);
});

test("V1 and V2 identities are different", () => {
  assert.notEqual(
    ids.legacyEventId,
    ids.universalEventId
  );
});

test("different clients have independent V2 identities", () => {
  const other = createMigrationIdentity({
    ...scope,
    clientId: "d".repeat(24)
  }, event);

  assert.notEqual(
    ids.universalEventId,
    other.universalEventId
  );
});

test("different integrations have independent V2 identities", () => {
  const other = createMigrationIdentity({
    ...scope,
    integrationId: "e".repeat(24)
  }, event);

  assert.notEqual(
    ids.universalEventId,
    other.universalEventId
  );
});

test("V1 payload preserves existing identity", () => {
  const payload = buildMigrationPayload(scope, stored);

  assert.equal(payload.version, 1);
  assert.equal(payload.eventId, stored._id);
});

test("V2 payload preserves original outbox record", () => {
  const before = JSON.stringify(stored);
  const payload = buildMigrationPayload(scope, stored, 2);

  assert.equal(payload.version, 2);
  assert.equal(payload.eventId, ids.universalEventId);
  assert.equal(JSON.stringify(stored), before);
});

test("repeated payload generation is deterministic", () => {
  assert.deepEqual(
    buildMigrationPayload(scope, stored, 2),
    buildMigrationPayload(scope, stored, 2)
  );
});

test("tampered outbox identity is rejected", () => {
  assert.throws(() => buildMigrationPayload(scope, {
    ...stored,
    _id: "0".repeat(64)
  }, 2), /OUTBOX_IDENTITY_MISMATCH/);
});

test("invalid tenant is rejected", () => {
  assert.throws(() => createMigrationIdentity({
    ...scope,
    clientId: "invalid"
  }, event), /INVALID_MIGRATION_IDENTITY/);
});

test("unsupported event version is rejected", () => {
  assert.throws(
    () => buildMigrationPayload(scope, stored, 3),
    /UNSUPPORTED_EVENT_VERSION/
  );
});

test("invalid event type is rejected", () => {
  assert.throws(() => createMigrationIdentity(scope, {
    ...event,
    eventType: "unknown.event"
  }), /INVALID_MIGRATION_IDENTITY/);
});

test("invalid timestamp is rejected", () => {
  assert.throws(() => buildMigrationPayload(scope, {
    ...stored,
    occurredAt: "invalid"
  }, 2), /INVALID_EVENT_TIMESTAMP/);
});

test("missing timestamp is rejected", () => {
  assert.throws(() => buildMigrationPayload(scope, {
    ...stored,
    occurredAt: null
  }, 2), /INVALID_EVENT_TIMESTAMP/);
});

test("future timestamp is rejected", () => {
  assert.throws(() => buildMigrationPayload(scope, {
    ...stored,
    occurredAt: new Date(Date.now() + 600000)
  }, 2), /INVALID_EVENT_TIMESTAMP/);
});
