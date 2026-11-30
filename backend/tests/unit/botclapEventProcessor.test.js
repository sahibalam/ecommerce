"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const mongoose = require("mongoose");

const {
  createProcessor
} = require("../../src/services/botclapEventProcessor");

const {
  createMonitoringService
} = require("../../src/services/botclapEventMonitoringService");

const {
  createEventJob
} = require("../../src/jobs/botclapEventJob");

function fixture({
  events = [{ _id: "event-1", attempts: 1 }],
  result = { accepted: true },
  enabled = true,
  complete = true,
  remainingTime
} = {}) {

  const writes = [];
  const pending = [...events];

  let calls = 0;

  const processor = createProcessor({
    isEnabled: () => enabled,

    queue: {
      async expireExhausted() {
        calls++;
        return 0;
      },

      async claimNext() {
        calls++;
        return pending.shift() || null;
      },

      async complete(event, values) {
        writes.push({ event, values });
        return complete;
      }
    },

    transport: {
      async dispatch() {
        calls++;

        if (result instanceof Error) {
          throw result;
        }

        return result;
      }
    }
  });

  return {
    writes,
    calls: () => calls,
    run: options => processor.processBatch({
      remainingTime,
      ...options
    })
  };
}

test("disabled processor performs no operations", async () => {
  const f = fixture({ enabled: false });

  const result = await f.run();

  assert.equal(result.enabled, false);
  assert.equal(f.calls(), 0);
});

test("accepted event is completed", async () => {
  const f = fixture();

  const result = await f.run();

  assert.equal(result.claimed, 1);
  assert.equal(result.accepted, 1);
  assert.equal(f.writes[0].values.status, "accepted");
});

test("temporary failure schedules retry", async () => {
  const f = fixture({
    result: {
      accepted: false,
      retryable: true,
      code: "UPSTREAM_503"
    }
  });

  const result = await f.run();

  assert.equal(result.retry, 1);
  assert.ok(
    f.writes[0].values.nextAttemptAt instanceof Date
  );
});

test("permanent failure is recorded", async () => {
  const f = fixture({
    result: {
      accepted: false,
      retryable: false,
      code: "UPSTREAM_403"
    }
  });

  assert.equal((await f.run()).failed, 1);
});

test("exhausted attempts become failed", async () => {
  const f = fixture({
    events: [{ _id: "event-1", attempts: 6 }],
    result: {
      retryable: true,
      code: "UPSTREAM_503"
    }
  });

  assert.equal((await f.run()).failed, 1);
});

test("changed integration cancels event", async () => {
  const f = fixture({
    result: { cancelled: true }
  });

  assert.equal((await f.run()).cancelled, 1);
});

test("unexpected transport error schedules retry", async () => {
  const f = fixture({
    result: new Error("Mock failure")
  });

  assert.equal((await f.run()).retry, 1);
});

test("lost lock cannot count as accepted", async () => {
  const f = fixture({ complete: false });

  const result = await f.run();

  assert.equal(result.accepted, 0);
  assert.equal(result.lockLost, 1);
});

test("insufficient execution time prevents claiming", async () => {
  const f = fixture({
    remainingTime: () => 5000
  });

  const result = await f.run();

  assert.equal(result.claimed, 0);
  assert.equal(f.calls(), 0);
});

test("batch size is bounded", async () => {
  const f = fixture({
    events: Array.from(
      { length: 10 },
      (_, index) => ({
        _id: String(index),
        attempts: 1
      })
    )
  });

  assert.equal(
    (await f.run({ limit: 2 })).claimed,
    2
  );
});

test("invalid batch size rejected", async () => {
  const f = fixture();

  await assert.rejects(() =>
    f.run({ limit: 100 })
  );
});

test("completion failure stops processing", async () => {
  const processor = createProcessor({
    isEnabled: () => true,

    queue: {
      async expireExhausted() {
        return 0;
      },

      async claimNext() {
        return { _id: "event-1", attempts: 1 };
      },

      async complete() {
        throw new Error("Mock database failure");
      }
    },

    transport: {
      async dispatch() {
        return { accepted: true };
      }
    }
  });

  const result = await processor.processBatch();

  assert.equal(result.errors, 1);
  assert.equal(result.claimed, 1);
  assert.equal(result.accepted, 0);
});

test("monitoring returns all status counts", async () => {
  const service = createMonitoringService({
    EventModel: {
      aggregate() {
        return {
          async option() {
            return [
              { _id: "pending", count: 3 },
              { _id: "accepted", count: 7 }
            ];
          }
        };
      }
    }
  });

  const result = await service.getSummary();

  assert.equal(result.total, 10);
  assert.equal(result.counts.failed, 0);
  assert.equal(result.awaitingProcessing, 3);
});

test("monitoring rejects invalid filters", async () => {
  const service = createMonitoringService({
    EventModel: {}
  });

  await assert.rejects(() =>
    service.getRecentEvents({ status: "invalid" })
  );

  await assert.rejects(() =>
    service.getRecentEvents({ limit: 500 })
  );
});

test("monitoring excludes internal fields", async () => {
  const service = createMonitoringService({
    EventModel: {
      find() {
        return {
          select() { return this; },
          sort() { return this; },
          limit() { return this; },
          maxTimeMS() { return this; },

          async lean() {
            return [{
              _id: "event-1",
              eventType: "order.confirmed",
              status: "failed",
              attempts: 6,
              entityId: "private-entity",
              lockToken: "private-lock",
              lastErrorCode: "unsafe error detail"
            }];
          }
        };
      }
    }
  });

  const [record] = await service.getRecentEvents();

  assert.equal(record.entityId, undefined);
  assert.equal(record.lockToken, undefined);
  assert.equal(record.lastErrorCode, null);
});

test("disabled Lambda job does not connect database", async () => {
  const job = createEventJob({
    isEnabled: () => false,

    async connectDatabase() {
      assert.fail("Unexpected database connection");
    }
  });

  assert.equal((await job()).enabled, false);
});

test("enabled job uses injected connector and processor", async () => {
  let connected = false;

  const job = createEventJob({
    isEnabled: () => true,

    async connectDatabase() {
      connected = true;
    },

    async processor(options) {
      assert.equal(connected, true);
      assert.equal(options.limit, 5);
      return { accepted: 2 };
    },

    logger: {
      info() {},
      error() {}
    }
  });

  const context = {
    getRemainingTimeInMillis: () => 28000
  };

  const result = await job({}, context);

  assert.equal(result.accepted, 2);
  assert.equal(
    context.callbackWaitsForEmptyEventLoop,
    false
  );
});

test("job errors do not expose sensitive details", async () => {
  const job = createEventJob({
    isEnabled: () => true,

    async connectDatabase() {
      throw new Error("Sensitive connection details");
    },

    logger: {
      info() {},

      error(message) {
        assert.ok(!message.includes("Sensitive"));
      }
    }
  });

  await assert.rejects(
    () => job(),
    /^Error: EVENT_JOB_FAILED$/
  );
});

test("database remains disconnected", () => {
  assert.equal(mongoose.connection.readyState, 0);
});
