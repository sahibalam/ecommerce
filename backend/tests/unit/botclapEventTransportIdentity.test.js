"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");

const {
  createMigrationIdentity
} = require("../../src/services/botclapEventMigrationIdentity");

const {
  credentialAllowed,
  buildTransportPayload,
  matchesLookupIdentity
} = require("../../src/services/botclapEventTransportIdentity");

const scope = {
  clientId: "a".repeat(24),
  integrationId: "b".repeat(24)
};

const key =
  "bc_live_" + "c".repeat(24) + "." + "d".repeat(64);

const settings = {
  revision: 7
};

const event = {
  eventType: "order.shipped",
  entityId: "e".repeat(24),
  occurrence: "initial",
  occurredAt: new Date(Date.now() - 1000)
};

const ids = createMigrationIdentity(scope, event);

const stored = {
  ...event,
  _id: ids.legacyEventId,
  integrationRevision: 7,
  status: "accepted"
};

const enabled = {
  BOTCLAP_EVENT_V2_DISPATCH_ENABLED: "true",
  BOTCLAP_EVENT_V2_LOOKUP_ENABLED: "true",
  BOTCLAP_NOTIFICATION_CLIENT_ID: scope.clientId,
  BOTCLAP_NOTIFICATION_INTEGRATION_ID: scope.integrationId,
  BOTCLAP_NOTIFICATION_APPROVED_REVISION: "7",
  BOTCLAP_NOTIFICATION_APPROVED_KEY_SHA256: crypto
    .createHash("sha256")
    .update(key)
    .digest("hex")
};

const v1Input = {
  ...scope,
  eventId: ids.legacyEventId
};

const v2Input = {
  ...scope,
  eventId: ids.universalEventId
};

test("default dispatch remains V1", () => {
  const payload = buildTransportPayload(
    stored, settings, key, {}
  );

  assert.equal(payload.version, 1);
  assert.equal(payload.eventId, stored._id);
});

test("authorized V2 dispatch uses universal identity", () => {
  const payload = buildTransportPayload(
    stored, settings, key, enabled
  );

  assert.equal(payload.version, 2);
  assert.equal(payload.eventId, ids.universalEventId);
});

test("V2 dispatch requires lookup compatibility", () => {
  assert.throws(() => buildTransportPayload(
    stored, settings, key, {
      ...enabled,
      BOTCLAP_EVENT_V2_LOOKUP_ENABLED: "false"
    }
  ), /V2_TRANSPORT_NOT_AUTHORIZED/);
});

test("credential binding accepts approved key", () => {
  assert.equal(
    credentialAllowed(settings, key, enabled),
    true
  );
});

test("changed key rejected", () => {
  assert.equal(
    credentialAllowed(
      settings,
      "bc_live_" + "f".repeat(24) + "." + "d".repeat(64),
      enabled
    ),
    false
  );
});

test("changed revision rejected", () => {
  assert.throws(() => buildTransportPayload(
    stored, { revision: 8 }, key, enabled
  ), /V2_TRANSPORT_NOT_AUTHORIZED/);
});

test("missing credential fingerprint rejected", () => {
  assert.equal(
    credentialAllowed(settings, key, {
      ...enabled,
      BOTCLAP_NOTIFICATION_APPROVED_KEY_SHA256: ""
    }),
    false
  );
});

test("invalid tenant scope rejected", () => {
  assert.throws(() => buildTransportPayload(
    stored, settings, key, {
      ...enabled,
      BOTCLAP_NOTIFICATION_CLIENT_ID: "invalid"
    }
  ), /INVALID_TRANSPORT_SCOPE/);
});

test("V1 lookup remains compatible", () => {
  assert.equal(
    matchesLookupIdentity(stored, v1Input, {}),
    true
  );
});

test("V2 lookup disabled by default", () => {
  assert.equal(
    matchesLookupIdentity(stored, v2Input, {}),
    false
  );
});

test("V2 lookup matches original legacy outbox", () => {
  assert.equal(
    matchesLookupIdentity(stored, v2Input, enabled),
    true
  );
});

test("foreign client V2 lookup rejected", () => {
  assert.equal(
    matchesLookupIdentity(stored, {
      ...v2Input,
      clientId: "f".repeat(24)
    }, enabled),
    false
  );
});

test("foreign integration V2 lookup rejected", () => {
  assert.equal(
    matchesLookupIdentity(stored, {
      ...v2Input,
      integrationId: "f".repeat(24)
    }, enabled),
    false
  );
});

test("tampered outbox record rejected", () => {
  assert.equal(
    matchesLookupIdentity({
      ...stored,
      _id: "0".repeat(64)
    }, v2Input, enabled),
    false
  );
});

test("unknown event ID rejected", () => {
  assert.equal(
    matchesLookupIdentity(stored, {
      ...v2Input,
      eventId: "0".repeat(64)
    }, enabled),
    false
  );
});

test("repeated dispatch preserves identity", () => {
  assert.deepEqual(
    buildTransportPayload(stored, settings, key, enabled),
    buildTransportPayload(stored, settings, key, enabled)
  );
});

test("transport generation never modifies outbox", () => {
  const before = JSON.stringify(stored);

  buildTransportPayload(stored, settings, key, enabled);

  assert.equal(JSON.stringify(stored), before);
});
