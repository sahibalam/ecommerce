"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const mongoose = require("mongoose");

const {
  createPurchaseAttributesService
} = require(
  "../../src/services/botclapPurchaseAttributesService"
);

const customerId = "a".repeat(24);

const since = new Date(
  "2026-01-01T00:00:00.000Z"
);

function fixture(records = []) {
  let pipeline;
  let calls = 0;

  const service = createPurchaseAttributesService({
    OrderModel: {
      aggregate(value) {
        calls++;
        pipeline = value;

        return {
          async option(options) {
            assert.equal(options.maxTimeMS, 5000);
            return records;
          }
        };
      }
    }
  });

  return {
    service,
    pipeline: () => pipeline,
    calls: () => calls
  };
}

test("purchase totals are absolute and customer scoped", async () => {
  const f = fixture([
    {
      totalOrders: 3,
      totalPurchaseAmountPaise: 450000,
      lastPurchaseAt: since
    }
  ]);

  const result =
    await f.service.getRegisteredPurchaseAttributes(
      customerId,
      { since }
    );

  assert.deepEqual(result, {
    totalOrders: 3,
    totalPurchaseAmountPaise: 450000,
    currency: "INR",
    lastPurchaseAt: since.toISOString()
  });

  const filter = f.pipeline()[0].$match;

  assert.equal(
    String(filter.customerId),
    customerId
  );

  assert.equal(filter.paymentStatus, "paid");

  assert.deepEqual(
    filter.status,
    { $ne: "cancelled" }
  );

  assert.equal(filter.currency, "INR");

  assert.equal(
    filter["communicationConsent.crmConsent"],
    true
  );

  assert.equal(filter.confirmedAt.$gte, since);

  assert.equal(
    filter["communicationConsent.recordedAt"].$gte,
    since
  );
});

test("repeated calculations do not increment totals", async () => {
  const f = fixture([
    {
      totalOrders: 2,
      totalPurchaseAmountPaise: 200000,
      lastPurchaseAt: since
    }
  ]);

  const first =
    await f.service.getRegisteredPurchaseAttributes(
      customerId,
      { since }
    );

  const second =
    await f.service.getRegisteredPurchaseAttributes(
      customerId,
      { since }
    );

  assert.deepEqual(first, second);
});

test("no eligible orders returns zero totals", async () => {
  const f = fixture();

  assert.deepEqual(
    await f.service.getRegisteredPurchaseAttributes(
      customerId,
      { since }
    ),
    {
      totalOrders: 0,
      totalPurchaseAmountPaise: 0,
      currency: "INR",
      lastPurchaseAt: null
    }
  );
});

test("invalid customer reference prevents database query", async () => {
  const f = fixture();

  await assert.rejects(
    () =>
      f.service.getRegisteredPurchaseAttributes(
        "invalid",
        { since }
      ),
    { message: "INVALID_CUSTOMER_REFERENCE" }
  );

  assert.equal(f.calls(), 0);
});

test("missing activation date prevents historical aggregation", async () => {
  const f = fixture();

  await assert.rejects(
    () =>
      f.service.getRegisteredPurchaseAttributes(
        customerId
      ),
    { message: "VALID_PURCHASE_START_REQUIRED" }
  );

  assert.equal(f.calls(), 0);
});

test("invalid aggregate rejected", async () => {
  const f = fixture([
    {
      totalOrders: 1,
      totalPurchaseAmountPaise: -500,
      lastPurchaseAt: since
    }
  ]);

  await assert.rejects(
    () =>
      f.service.getRegisteredPurchaseAttributes(
        customerId,
        { since }
      ),
    { message: "INVALID_PURCHASE_AGGREGATE" }
  );
});

test("database remains disconnected", () => {
  assert.equal(mongoose.connection.readyState, 0);
});
