"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");

const {
  WINDOW_MS,
  RETENTION_MS,
  INTEGRATION_LIMIT,
  CUSTOMER_LIMIT,
  counterKey,
  createDistributedRateLimiter
} = require(
  "../../src/services/botclapTrackingDistributedRateLimit"
);

const input = {
  integrationId: "a".repeat(24),
  clientId: "b".repeat(24),
  wabaId: "123456789",
  phoneNumber: "919876543210"
};

function fixture() {
  let now = 1800000000000;

  const records = new Map();

  const collection = {
    async findOneAndUpdate(filter, update, options) {
      assert.equal(options.returnDocument, "after");
      assert.equal(options.writeConcern.w, "majority");

      let record = records.get(filter._id);

      if (!record) {
        if (!options.upsert) return null;

        record = {
          count: 0,
          ...update.$setOnInsert
        };

        records.set(filter._id, record);
      }

      record.count += update.$inc.count;

      return { count: record.count };
    }
  };

  function create() {
    return createDistributedRateLimiter({
      getCollection: () => collection,
      clock: () => now
    });
  }

  return {
    records,
    collection,
    create,
    advance(ms) {
      now += ms;
    }
  };
}

test("valid request consumes integration and customer counters", async () => {
  const f = fixture();

  const result = await f.create()(input);

  assert.equal(result.allowed, true);
  assert.equal(f.records.size, 2);
});

test("customer limit permits exactly ten requests", async () => {
  const f = fixture();
  const check = f.create();

  for (let i = 0; i < CUSTOMER_LIMIT; i++) {
    assert.equal((await check(input)).allowed, true);
  }

  const denied = await check(input);

  assert.equal(denied.allowed, false);
  assert.equal(denied.unavailable, false);
  assert.ok(denied.retryAfter > 0);
});

test("independent limiter instances share customer counters", async () => {
  const f = fixture();

  const first = f.create();
  const second = f.create();

  for (let i = 0; i < CUSTOMER_LIMIT; i++) {
    assert.equal((await first(input)).allowed, true);
  }

  assert.equal((await second(input)).allowed, false);
});

test("parallel requests cannot exceed mocked atomic counter limit", async () => {
  const f = fixture();

  const results = await Promise.all(
    Array.from({ length: 30 }, () => f.create()(input))
  );

  assert.equal(
    results.filter(result => result.allowed).length,
    CUSTOMER_LIMIT
  );
});

test("integration limit applies across different customers", async () => {
  const f = fixture();
  const check = f.create();

  for (let i = 0; i < INTEGRATION_LIMIT; i++) {
    const result = await check({
      ...input,
      phoneNumber: "919" + String(i).padStart(9, "0")
    });

    assert.equal(result.allowed, true);
  }

  const result = await check({
    ...input,
    phoneNumber: "918888888888"
  });

  assert.equal(result.allowed, false);
  assert.equal(result.unavailable, false);
});

test("different customers have separate customer limits", async () => {
  const f = fixture();
  const check = f.create();

  for (let i = 0; i < CUSTOMER_LIMIT; i++) {
    await check(input);
  }

  assert.equal((await check(input)).allowed, false);

  assert.equal((await check({
    ...input,
    phoneNumber: "918888888888"
  })).allowed, true);
});

test("different integrations have separate counters", async () => {
  const f = fixture();
  const check = f.create();

  for (let i = 0; i < CUSTOMER_LIMIT; i++) {
    await check(input);
  }

  assert.equal((await check({
    ...input,
    integrationId: "c".repeat(24)
  })).allowed, true);
});

test("new time window restores request allowance", async () => {
  const f = fixture();
  const check = f.create();

  for (let i = 0; i < CUSTOMER_LIMIT; i++) {
    await check(input);
  }

  assert.equal((await check(input)).allowed, false);

  f.advance(WINDOW_MS);

  assert.equal((await check(input)).allowed, true);
});

test("counter expiry includes retention interval", async () => {
  const f = fixture();

  await f.create()(input);

  for (const record of f.records.values()) {
    assert.equal(
      record.expiresAt.getTime(),
      1800000000000 + WINDOW_MS + RETENTION_MS
    );
  }
});

test("counter keys do not contain raw customer phone numbers", () => {
  const key = counterKey(
    "customer",
    [input.phoneNumber],
    1800000000000
  );

  assert.match(key, /^[a-f0-9]{64}$/);
  assert.equal(key.includes(input.phoneNumber), false);
});

test("invalid identity cannot create counters", async () => {
  const f = fixture();

  const result = await f.create()({
    ...input,
    phoneNumber: "invalid"
  });

  assert.equal(result.allowed, false);
  assert.equal(result.unavailable, true);
  assert.equal(f.records.size, 0);
});

test("database failure denies request", async () => {
  const check = createDistributedRateLimiter({
    getCollection() {
      throw Error("DATABASE_FAILURE");
    }
  });

  assert.deepEqual(await check(input), {
    allowed: false,
    unavailable: true
  });
});

test("invalid clock denies request", async () => {
  const check = createDistributedRateLimiter({
    clock: () => NaN
  });

  assert.deepEqual(await check(input), {
    allowed: false,
    unavailable: true
  });
});

test("invalid counter result denies request", async () => {
  const check = createDistributedRateLimiter({
    getCollection: () => ({
      async findOneAndUpdate() {
        return { count: "1" };
      }
    })
  });

  assert.deepEqual(await check(input), {
    allowed: false,
    unavailable: true
  });
});

test("duplicate-key race retries without upsert", async () => {
  let calls = 0;

  const check = createDistributedRateLimiter({
    getCollection: () => ({
      async findOneAndUpdate(filter, update, options) {
        calls++;

        if (calls === 1) {
          throw Object.assign(Error("duplicate"), {
            code: 11000
          });
        }

        if (calls === 2) {
          assert.equal(options.upsert, false);
        }

        return { count: 1 };
      }
    })
  });

  assert.equal((await check(input)).allowed, true);
  assert.equal(calls, 3);
});

test("failed duplicate-key retry denies request", async () => {
  const check = createDistributedRateLimiter({
    getCollection: () => ({
      async findOneAndUpdate() {
        throw Object.assign(Error("duplicate"), {
          code: 11000
        });
      }
    })
  });

  assert.deepEqual(await check(input), {
    allowed: false,
    unavailable: true
  });
});
