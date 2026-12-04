"use strict";

const crypto = require("node:crypto");

const TYPES = new Set([
  "order.confirmed",
  "payment.confirmed",
  "order.shipped",
  "order.delivered"
]);

function hash(value) {
  return crypto
    .createHash("sha256")
    .update(JSON.stringify(value))
    .digest("hex");
}

function validId(value) {
  return typeof value === "string" &&
    /^[a-f0-9]{24}$/.test(value);
}

function createMigrationIdentity(scope, event) {
  if (
    !scope ||
    !validId(scope.clientId) ||
    !validId(scope.integrationId) ||
    !event ||
    !TYPES.has(event.eventType) ||
    !validId(event.entityId) ||
    typeof event.occurrence !== "string" ||
    !/^[A-Za-z0-9_-]{1,80}$/.test(event.occurrence)
  ) {
    throw new Error("INVALID_MIGRATION_IDENTITY");
  }

  const parts = [
    event.eventType,
    event.entityId,
    event.occurrence
  ];

  const legacyEventId = hash([
    "beauty-ecommerce",
    "v1",
    ...parts
  ]);

  const universalEventId = hash([
    "botclap-universal-event",
    "v2",
    scope.clientId,
    scope.integrationId,
    ...parts
  ]);

  return Object.freeze({
    legacyEventId,
    universalEventId
  });
}

function buildMigrationPayload(scope, event, version = 1) {
  if (![1, 2].includes(version)) {
    throw new Error("UNSUPPORTED_EVENT_VERSION");
  }

  const ids = createMigrationIdentity(scope, event);

  // Preserve existing outbox storage identity.
  if (event._id !== ids.legacyEventId) {
    throw new Error("OUTBOX_IDENTITY_MISMATCH");
  }

  if (
    !(event.occurredAt instanceof Date) &&
    typeof event.occurredAt !== "string"
  ) {
    throw new Error("INVALID_EVENT_TIMESTAMP");
  }

  const date = new Date(event.occurredAt);

  if (
    !Number.isFinite(date.getTime()) ||
    date.getTime() > Date.now() + 300000
  ) {
    throw new Error("INVALID_EVENT_TIMESTAMP");
  }

  if (
    typeof event.occurredAt === "string" &&
    date.toISOString() !== event.occurredAt
  ) {
    throw new Error("NON_CANONICAL_EVENT_TIMESTAMP");
  }

  return Object.freeze({
    version,
    eventId: version === 1
      ? ids.legacyEventId
      : ids.universalEventId,
    eventType: event.eventType,
    entityId: event.entityId,
    occurrence: event.occurrence,
    occurredAt: date.toISOString()
  });
}

module.exports = {
  createMigrationIdentity,
  buildMigrationPayload
};
