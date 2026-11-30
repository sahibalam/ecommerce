"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const mongoose = require("mongoose");

const {
  createReconciliationService
} = require(
  "../../src/services/botclapCustomerReconciliationService"
);

function fixture() {
  const calls = [];
  const jobs = [];

  const customer = {
    _id: "a".repeat(24)
  };

  const guest = {
    _id: "b".repeat(24)
  };

  function model(type, records) {
    return {
      find(filter) {
        calls.push({ type, filter });

        return {
          select() { return this; },
          sort() { return this; },
          limit() { return this; },
          maxTimeMS() { return this; },

          async lean() {
            return records;
          }
        };
      }
    };
  }

  const options = {
    isEnabled: () => true,

    CustomerModel: model("customer", [customer]),

    OrderModel: model("guest", [guest]),

    SettingsModel: {
      findById() {
        return {
          select() { return this; },

          async lean() {
            return {
              enabled: true,
              customerSyncEnabled: true,
      contactsWriteAllowed: true,
              connectionStatus: "connected",
              revision: 1
            };
          }
        };
      }
    },

    enqueue: {
      async enqueueRegisteredCustomer(record) {
        jobs.push(record._id);
        return { queued: true };
      },

      async enqueueGuestOrder(record) {
        jobs.push(record._id);
        return { queued: true };
      }
    }
  };

  return { options, calls, jobs };
}

test("disabled reconciliation performs no queries", async () => {
  const f = fixture();

  const service = createReconciliationService({
    ...f.options,
    isEnabled: () => false
  });

  const result = await service.reconcile();

  assert.equal(result.enabled, false);
  assert.equal(f.calls.length, 0);
  assert.equal(f.jobs.length, 0);
});

test("explicit start date required to prevent automatic historical sync", async () => {
  const f = fixture();

  const service =
    createReconciliationService(f.options);

  await assert.rejects(
    () => service.reconcile(),
    {
      message: "VALID_RECONCILIATION_START_REQUIRED"
    }
  );

  assert.equal(f.calls.length, 0);
});

test("consenting registered customers and paid guests are selected", async () => {
  const f = fixture();

  const service =
    createReconciliationService(f.options);

  const since = new Date("2026-01-01T00:00:00.000Z");

  const result = await service.reconcile({
    since,
    limit: 10
  });

  assert.equal(result.scanned, 2);
  assert.equal(result.queued, 2);

  assert.equal(
    f.calls[0].filter.isActive,
    true
  );

  assert.equal(
    f.calls[0].filter[
      "communicationConsent.crmConsent"
    ],
    true
  );

  assert.equal(
    f.calls[0].filter[
      "communicationConsent.recordedAt"
    ].$gte,
    since
  );

  assert.equal(
    f.calls[1].filter.paymentStatus,
    "paid"
  );

  assert.equal(
    f.calls[1].filter.customerId,
    null
  );

  assert.deepEqual(
    f.calls[1].filter.status,
    { $ne: "cancelled" }
  );

  assert.equal(
    result.customerCursor,
    "a".repeat(24)
  );

  assert.equal(
    result.guestCursor,
    "b".repeat(24)
  );
});

test("queue failure does not advance failed record cursor", async () => {
  const f = fixture();

  const service = createReconciliationService({
    ...f.options,

    enqueue: {
      ...f.options.enqueue,

      async enqueueRegisteredCustomer() {
        return {
          queued: false,
          reason: "CUSTOMER_ENQUEUE_UNAVAILABLE"
        };
      }
    }
  });

  const result = await service.reconcile({
    since: new Date("2026-01-01T00:00:00.000Z")
  });

  assert.equal(result.errors, 1);
  assert.equal(result.customerCursor, null);
  assert.equal(result.customersComplete, false);
});

test("invalid cursor rejected", async () => {
  const f = fixture();

  const service =
    createReconciliationService(f.options);

  await assert.rejects(
    () => service.reconcile({
      since: new Date("2026-01-01T00:00:00.000Z"),
      customerCursor: "invalid"
    }),
    { message: "INVALID_RECONCILIATION_CURSOR" }
  );
});

test("database remains disconnected", () => {
  assert.equal(mongoose.connection.readyState, 0);
});
