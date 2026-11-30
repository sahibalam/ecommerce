"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const mongoose = require("mongoose");

const Model = require("../../src/models/BotClapEventOutbox");

const {
  createEvent,
  featureAllowed,
  dispatchAllowed,
  retryDelay,
  failureUpdate,
  classifyHttpStatus
} = require("../../src/services/botclapEventPolicy");

const {
  createOutboxService
} = require("../../src/services/botclapEventOutboxService");

const {
  createDispatcher,
  EVENT_URL
} = require("../../src/services/botclapEventDispatchService");

const input = {
  eventType: "order.confirmed",
  entityId: "a".repeat(24),
  occurrence: "confirmed",
  occurredAt: "2026-11-30T10:00:00.000Z",
  integrationRevision: 1
};

const event = createEvent(input);

const settings = {
  enabled: true,
  connectionStatus: "connected",
  orderConfirmationEnabled: true,
  revision: 1,
  credential: { mock: true }
};

const key =
  "bc_live_" +
  "a".repeat(24) +
  "." +
  "b".repeat(64);

test("event ID is deterministic", () => {
  assert.equal(
    createEvent(input)._id,
    createEvent(input)._id
  );

  assert.equal(event._id.length, 64);
});

test("different event types have different IDs", () => {
  assert.notEqual(
    event._id,
    createEvent({
      ...input,
      eventType: "payment.confirmed"
    })._id
  );
});

test("different occurrences have different IDs", () => {
  assert.notEqual(
    event._id,
    createEvent({
      ...input,
      occurrence: "second"
    })._id
  );
});

test("unknown event type rejected", () => {
  assert.throws(() => createEvent({
    ...input,
    eventType: "unknown"
  }));
});

test("unexpected personal information rejected", () => {
  assert.throws(() => createEvent({
    ...input,
    phoneNumber: "919999999999"
  }));
});

test("unexpected credential rejected", () => {
  assert.throws(() => createEvent({
    ...input,
    apiKey: key
  }));
});

test("invalid entity ID rejected", () => {
  assert.throws(() => createEvent({
    ...input,
    entityId: "invalid"
  }));
});

test("invalid date rejected", () => {
  assert.throws(() => createEvent({
    ...input,
    occurredAt: "invalid"
  }));
});

test("outbox model validates offline", () => {
  const document = new Model(event);

  assert.equal(document.validateSync(), undefined);
  assert.equal(document.status, "pending");
  assert.equal(document.attempts, 0);
});

test("master disable prevents automation", () => {
  assert.equal(featureAllowed({
    ...settings,
    enabled: false
  }, event.eventType), false);
});

test("individual feature must be enabled", () => {
  assert.equal(featureAllowed({
    ...settings,
    orderConfirmationEnabled: false
  }, event.eventType), false);
});

test("changed integration revision blocks old event", () => {
  assert.equal(dispatchAllowed({
    ...settings,
    revision: 2
  }, event), false);
});

test("retry uses exponential backoff", () => {
  assert.equal(retryDelay(1, () => 0), 30000);
  assert.equal(retryDelay(2, () => 0), 60000);
  assert.equal(retryDelay(3, () => 0), 120000);
});

test("temporary HTTP errors are retryable", () => {
  for (const status of [408, 429, 500, 503]) {
    assert.equal(
      classifyHttpStatus(status).retryable,
      true
    );
  }
});

test("authorization errors are permanent", () => {
  for (const status of [400, 401, 403, 404]) {
    assert.equal(
      classifyHttpStatus(status).retryable,
      false
    );
  }
});

test("maximum attempts prevent infinite retries", () => {
  const result = failureUpdate(6, {
    retryable: true,
    code: "UPSTREAM_503"
  });

  assert.equal(result.status, "failed");
  assert.equal(result.nextAttemptAt, null);
});

test("temporary failure schedules retry", () => {
  const result = failureUpdate(1, {
    retryable: true,
    code: "UPSTREAM_503"
  });

  assert.equal(result.status, "retry");
  assert.ok(result.nextAttemptAt instanceof Date);
  assert.equal(result.lockToken, null);
});

test("unsafe error details are not persisted", () => {
  const result = failureUpdate(1, {
    retryable: false,
    code: key
  });

  assert.equal(result.lastErrorCode, "DISPATCH_FAILED");
});

test("enqueue uses deterministic atomic upsert", async () => {
  const stored = new Set();

  const service = createOutboxService({
    EventModel: {
      async updateOne(filter, update, options) {
        assert.equal(options.upsert, true);
        assert.ok(update.$setOnInsert);

        const exists = stored.has(filter._id);

        stored.add(filter._id);

        return {
          upsertedCount: exists ? 0 : 1
        };
      }
    }
  });

  assert.equal(
    (await service.enqueue(input, { settings })).queued,
    true
  );

  assert.equal(
    (await service.enqueue(input, { settings })).queued,
    false
  );
});

test("disabled feature performs no database write", async () => {
  const service = createOutboxService({
    EventModel: {
      async updateOne() {
        assert.fail("Unexpected write");
      }
    }
  });

  const result = await service.enqueue(input, {
    settings: {
      ...settings,
      enabled: false
    }
  });

  assert.equal(result.queued, false);
});

test("claim increments attempts and sets lease", async () => {
  const service = createOutboxService({
    EventModel: {
      findOneAndUpdate(filter, update) {
        assert.equal(filter.attempts.$lt, 6);
        assert.equal(update.$inc.attempts, 1);
        assert.equal(update.$set.status, "processing");
        assert.ok(update.$set.lockToken);

        return {
          async lean() {
            return {
              ...event,
              attempts: 1,
              status: "processing"
            };
          }
        };
      }
    }
  });

  const result = await service.claimNext();

  assert.ok(result.lockToken);
});

test("completion requires matching lock token", async () => {
  const service = createOutboxService({
    EventModel: {
      async updateOne(filter) {
        assert.equal(filter.lockToken, "test-lock");
        assert.equal(filter.status, "processing");
        assert.ok(filter.lockedUntil.$gt instanceof Date);

        return { matchedCount: 0 };
      }
    }
  });

  assert.equal(await service.complete({
    ...event,
    lockToken: "test-lock"
  }, {
    status: "accepted"
  }), false);
});

test("dispatch disabled prevents external calls", async () => {
  const dispatcher = createDispatcher({
    isEnabled: () => false,
    loadSettings: async () => {
      assert.fail("Unexpected settings query");
    },
    fetchImpl: async () => {
      assert.fail("Unexpected network call");
    }
  });

  const result = await dispatcher.dispatch(event);

  assert.equal(result.code, "DISPATCH_DISABLED");
});

function dispatcher(fetchImpl, customSettings = settings) {
  return createDispatcher({
    isEnabled: () => true,
    loadSettings: async () => customSettings,
    decrypt: () => key,
    fetchImpl
  });
}

test("dispatch uses fixed URL and idempotency key", async () => {
  const service = dispatcher(async (url, options) => {
    assert.equal(url, EVENT_URL);
    assert.equal(options.redirect, "error");
    assert.equal(options.method, "POST");

    assert.equal(
      options.headers.Authorization,
      "Bearer " + key
    );

    assert.equal(
      options.headers["Idempotency-Key"],
      event._id
    );

    assert.ok(!options.body.includes(key));

    const body = JSON.parse(options.body);

    assert.equal(body.eventId, event._id);
    assert.equal(body.entityId, event.entityId);

    return new Response(JSON.stringify({
      success: true,
      accepted: true,
      eventId: event._id
    }), { status: 202 });
  });

  assert.equal(
    (await service.dispatch(event)).accepted,
    true
  );
});

test("invalid acknowledgement is not accepted", async () => {
  const service = dispatcher(async () =>
    new Response(JSON.stringify({
      success: true,
      accepted: true,
      eventId: "wrong-id"
    }), { status: 202 })
  );

  const result = await service.dispatch(event);

  assert.equal(result.accepted, false);
  assert.equal(result.retryable, true);
});

test("network failure is retryable", async () => {
  const service = dispatcher(async () => {
    throw new Error("Mock network failure");
  });

  const result = await service.dispatch(event);

  assert.equal(result.accepted, false);
  assert.equal(result.retryable, true);
});

test("expired authorization stops retry", async () => {
  const service = dispatcher(async () =>
    new Response("", { status: 401 })
  );

  const result = await service.dispatch(event);

  assert.equal(result.retryable, false);
});

test("changed settings cancel dispatch", async () => {
  const service = dispatcher(async () => {
    assert.fail("Unexpected network call");
  }, {
    ...settings,
    revision: 2
  });

  const result = await service.dispatch(event);

  assert.equal(result.cancelled, true);
});

test("oversized response is rejected", async () => {
  const service = dispatcher(async () =>
    new Response("x".repeat(20000), { status: 200 })
  );

  assert.equal(
    (await service.dispatch(event)).accepted,
    false
  );
});

test("database remains disconnected", () => {
  assert.equal(mongoose.connection.readyState, 0);
});
