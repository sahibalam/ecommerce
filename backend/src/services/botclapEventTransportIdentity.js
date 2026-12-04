"use strict";

const crypto = require("node:crypto");

const {
  createMigrationIdentity,
  buildMigrationPayload
} = require("./botclapEventMigrationIdentity");

function getScope(env = process.env) {
  const scope = {
    clientId: env.BOTCLAP_NOTIFICATION_CLIENT_ID,
    integrationId: env.BOTCLAP_NOTIFICATION_INTEGRATION_ID
  };

  if (
    !/^[a-f0-9]{24}$/.test(scope.clientId || "") ||
    !/^[a-f0-9]{24}$/.test(scope.integrationId || "")
  ) {
    throw new Error("INVALID_TRANSPORT_SCOPE");
  }

  return scope;
}

function credentialAllowed(settings, key, env) {
  const expected = env.BOTCLAP_NOTIFICATION_APPROVED_KEY_SHA256;

  if (
    !Number.isSafeInteger(settings?.revision) ||
    String(settings.revision) !==
      env.BOTCLAP_NOTIFICATION_APPROVED_REVISION ||
    typeof key !== "string" ||
    !/^bc_live_[a-f0-9]{24}\.[a-f0-9]{64}$/.test(key) ||
    !/^[a-f0-9]{64}$/.test(expected || "")
  ) return false;

  const actual = crypto
    .createHash("sha256")
    .update(key)
    .digest();

  return crypto.timingSafeEqual(
    actual,
    Buffer.from(expected, "hex")
  );
}

function buildTransportPayload(
  event,
  settings,
  key,
  env = process.env
) {
  if (env.BOTCLAP_EVENT_V2_DISPATCH_ENABLED !== "true") {
    return {
      version: 1,
      eventId: event._id,
      eventType: event.eventType,
      entityId: event.entityId,
      occurrence: event.occurrence,
      occurredAt: new Date(event.occurredAt).toISOString()
    };
  }

  if (
    env.BOTCLAP_EVENT_V2_LOOKUP_ENABLED !== "true" ||
    !credentialAllowed(settings, key, env)
  ) {
    throw new Error("V2_TRANSPORT_NOT_AUTHORIZED");
  }

  return buildMigrationPayload(
    getScope(env),
    event,
    2
  );
}

function matchesLookupIdentity(
  event,
  input,
  env = process.env
) {
  if (!event || !input) return false;

  try {
    const legacyId = crypto
      .createHash("sha256")
      .update(JSON.stringify([
        "beauty-ecommerce",
        "v1",
        event.eventType,
        event.entityId,
        event.occurrence
      ]))
      .digest("hex");

    if (String(event._id) !== legacyId) {
      return false;
    }

    if (input.eventId === legacyId) {
      return true;
    }

    if (
      env.BOTCLAP_EVENT_V2_LOOKUP_ENABLED !== "true"
    ) return false;

    const scope = getScope(env);

    if (
      scope.clientId !== input.clientId ||
      scope.integrationId !== input.integrationId
    ) return false;

    const ids = createMigrationIdentity(scope, event);

    return input.eventId === ids.universalEventId;

  } catch {
    return false;
  }
}

module.exports = {
  getScope,
  credentialAllowed,
  buildTransportPayload,
  matchesLookupIdentity
};
