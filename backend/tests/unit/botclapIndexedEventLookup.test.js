"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");

const {
  createMigrationIdentity
} = require("../../src/services/botclapEventMigrationIdentity");

const {
  createIndexedEventLookup
} = require("../../src/services/botclapIndexedEventLookup");

const scope = {
  clientId: "a".repeat(24),
  integrationId: "b".repeat(24)
};

const event = {
  eventType: "order.shipped",
  entityId: "c".repeat(24),
  occurrence: "initial",
  occurredAt: new Date(),
  integrationRevision: 7,
  status: "accepted"
};

const ids = createMigrationIdentity(scope, event);

const outbox = {
  ...event,
  _id: ids.legacyEventId
};

const input = {
  ...scope,
  eventId: ids.universalEventId
};

function fixture() {
  const aliases = new Map();
  const events = new Map([[outbox._id, {...outbox}]]);

  const env = {
    BOTCLAP_EVENT_V2_LOOKUP_ENABLED: "true",
    BOTCLAP_NOTIFICATION_CLIENT_ID: scope.clientId,
    BOTCLAP_NOTIFICATION_INTEGRATION_ID: scope.integrationId,
    BOTCLAP_NOTIFICATION_APPROVED_REVISION: "7"
  };

  function model(rows) {
    return {
      findById(id) {
        return {
          read() { return this; },
          readConcern() { return this; },
          maxTimeMS() { return this; },
          async lean() {
            return rows.get(id) || null;
          }
        };
      },

      async updateOne(query, update, options) {
        assert.equal(options.upsert, true);
        assert.equal(options.writeConcern.w, "majority");

        if (!rows.has(query._id)) {
          rows.set(query._id, {
            ...update.$setOnInsert
          });
        }

        return {acknowledged:true};
      }
    };
  }

  const service = createIndexedEventLookup({
    AliasModel: model(aliases),
    OutboxModel: model(events),
    env
  });

  return {
    ...service,
    aliases,
    events,
    env
  };
}

test("register and resolve indexed alias", async () => {
  const f = fixture();

  assert.equal(
    await f.register(scope, outbox),
    input.eventId
  );

  assert.equal(
    (await f.resolve(input))._id,
    outbox._id
  );
});

test("repeated registration remains idempotent", async () => {
  const f = fixture();

  await f.register(scope, outbox);
  await f.register(scope, outbox);

  assert.equal(f.aliases.size, 1);
});

test("50 simulated registrations share one alias", async () => {
  const f = fixture();

  await Promise.all(
    Array.from({length:50}, () =>
      f.register(scope, outbox)
    )
  );

  assert.equal(f.aliases.size, 1);
});

test("missing alias rejected", async () => {
  assert.equal(await fixture().resolve(input), null);
});

test("foreign client lookup rejected", async () => {
  const f = fixture();

  await f.register(scope, outbox);

  assert.equal(await f.resolve({
    ...input,
    clientId: "d".repeat(24)
  }), null);
});

test("foreign integration lookup rejected", async () => {
  const f = fixture();

  await f.register(scope, outbox);

  assert.equal(await f.resolve({
    ...input,
    integrationId: "d".repeat(24)
  }), null);
});

test("changed revision rejects lookup", async () => {
  const f = fixture();

  await f.register(scope, outbox);

  f.env.BOTCLAP_NOTIFICATION_APPROVED_REVISION = "8";

  assert.equal(await f.resolve(input), null);
});

test("disabled feature rejects lookup", async () => {
  const f = fixture();

  await f.register(scope, outbox);

  f.env.BOTCLAP_EVENT_V2_LOOKUP_ENABLED = "false";

  assert.equal(await f.resolve(input), null);
});

test("missing outbox record rejected", async () => {
  const f = fixture();

  f.events.clear();

  await assert.rejects(
    f.register(scope, outbox),
    /OUTBOX_NOT_VERIFIED/
  );
});

test("tampered alias rejected", async () => {
  const f = fixture();

  await f.register(scope, outbox);

  f.aliases.get(input.eventId).legacyEventId =
    "0".repeat(64);

  assert.equal(await f.resolve(input), null);
});

test("conflicting existing alias cannot be overwritten", async () => {
  const f = fixture();

  await f.register(scope, outbox);

  f.aliases.get(input.eventId).clientId =
    "d".repeat(24);

  await assert.rejects(
    f.register(scope, outbox),
    /ALIAS_IDENTITY_CONFLICT/
  );
});

test("outbox identity is never changed", async () => {
  const f = fixture();

  const before = JSON.stringify(
    f.events.get(outbox._id)
  );

  await f.register(scope, outbox);
  await f.resolve(input);

  assert.equal(
    JSON.stringify(f.events.get(outbox._id)),
    before
  );
});
