"use strict";

const crypto = require("node:crypto");

const {
  eventSchema,
  EVENT_FEATURES
} = require("../validators/botclapEventValidation");

const MAX_ATTEMPTS = 6;
const LOCK_MS = 60000;

function createEvent(input) {
  const event = eventSchema.parse(input);

  const eventId = crypto
    .createHash("sha256")
    .update(JSON.stringify([
      "beauty-ecommerce",
      "v1",
      event.eventType,
      event.entityId,
      event.occurrence
    ]))
    .digest("hex");

  return {
    _id: eventId,
    ...event,
    occurredAt: new Date(event.occurredAt)
  };
}

function featureAllowed(settings, eventType) {
  const feature = EVENT_FEATURES[eventType];

  return Boolean(
    feature &&
    settings?.enabled === true &&
    settings.connectionStatus === "connected" &&
    settings[feature] === true
  );
}

function dispatchAllowed(settings, event) {
  return Boolean(
    featureAllowed(settings, event.eventType) &&
    settings.revision === event.integrationRevision &&
    settings.credential
  );
}

function retryDelay(attempt, random = Math.random) {
  if (
    !Number.isSafeInteger(attempt) ||
    attempt < 1 ||
    attempt > MAX_ATTEMPTS
  ) {
    throw new Error("Invalid retry attempt");
  }

  const base = Math.min(
    3600000,
    30000 * (2 ** (attempt - 1))
  );

  const jitter = Math.floor(
    base * 0.2 * random()
  );

  return base + jitter;
}

function classifyHttpStatus(status) {
  if (
    status === 408 ||
    status === 425 ||
    status === 429 ||
    (status >= 500 && status <= 599)
  ) {
    return {
      retryable: true,
      code: "UPSTREAM_" + status
    };
  }

  return {
    retryable: false,
    code: "UPSTREAM_" + status
  };
}

function failureUpdate(
  attempts,
  result,
  now = new Date()
) {
  const retry =
    result.retryable === true &&
    attempts < MAX_ATTEMPTS;

  const code =
    typeof result.code === "string" &&
    /^[A-Z0-9_]{1,80}$/.test(result.code)
      ? result.code
      : "DISPATCH_FAILED";

  return {
    status: retry ? "retry" : "failed",
    nextAttemptAt: retry
      ? new Date(now.getTime() + retryDelay(attempts))
      : null,
    lastErrorCode: code,
    lockedUntil: null,
    lockToken: null,
    finishedAt: retry ? null : now
  };
}

module.exports = {
  MAX_ATTEMPTS,
  LOCK_MS,
  createEvent,
  featureAllowed,
  dispatchAllowed,
  retryDelay,
  classifyHttpStatus,
  failureUpdate
};
