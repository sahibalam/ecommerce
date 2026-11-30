"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const mongoose = require("mongoose");

const {
  createBusinessHooks
} = require(
  "../../src/services/botclapCustomerBusinessHooks"
);

const customerId = "a".repeat(24);

function fixture() {
  let enabled = true;
  let reads = 0;
  let registrations = 0;
  let refreshes = 0;
  let fail = false;

  const customer = {
    _id: customerId,
    isActive: true,
    communicationConsent: {
      crmConsent: true,
      marketingConsent: false
    }
  };

  const order = {
    customerId,
    paymentStatus: "paid",
    status: "confirmed",
    communicationConsent: {
      crmConsent: true
    }
  };

  const hooks = createBusinessHooks({
    isEnabled: () => enabled,

    CustomerModel: {
      findById(id) {
        reads++;
        assert.equal(id, customerId);

        return {
          select() { return this; },
          maxTimeMS() { return this; },
          async lean() {
            if (fail) throw new Error("Offline failure");
            return customer;
          }
        };
      }
    },

    enqueueService: {
      async enqueueRegisteredCustomer() {
        registrations++;

        if (fail) throw new Error("Offline failure");

        return { queued: true };
      },

      async refreshRegisteredCustomer() {
        refreshes++;

        return { queued: true };
      }
    },

    logger: {
      warn() {}
    }
  });

  return {
    hooks,
    customer,
    order,
    disable() { enabled = false; },
    fail() { fail = true; },

    counts() {
      return { reads, registrations, refreshes };
    }
  };
}

test("disabled hooks do not access database or queue", async () => {
  const f = fixture();

  f.disable();

  await f.hooks.afterRegistration(f.customer);
  await f.hooks.afterPayment(f.order);

  await f.hooks.afterCancellation({
    ...f.order,
    status: "cancelled"
  });

  assert.deepEqual(f.counts(), {
    reads: 0,
    registrations: 0,
    refreshes: 0
  });
});

test("eligible registration queues customer", async () => {
  const f = fixture();

  const result =
    await f.hooks.afterRegistration(f.customer);

  assert.equal(result.queued, true);
  assert.equal(f.counts().registrations, 1);
});

test("registration without consent is skipped", async () => {
  const f = fixture();

  f.customer.communicationConsent.crmConsent = false;

  const result =
    await f.hooks.afterRegistration(f.customer);

  assert.equal(result.queued, false);
  assert.equal(f.counts().registrations, 0);
});

test("paid registered order requests purchase refresh", async () => {
  const f = fixture();

  const result =
    await f.hooks.afterPayment(f.order);

  assert.equal(result.queued, true);
  assert.equal(f.counts().refreshes, 1);
});

test("guest order cannot request CRM refresh", async () => {
  const f = fixture();

  const result = await f.hooks.afterPayment({
    ...f.order,
    customerId: null
  });

  assert.equal(result.queued, false);
  assert.equal(f.counts().reads, 0);
});

test("unpaid order cannot request CRM refresh", async () => {
  const f = fixture();

  const result = await f.hooks.afterPayment({
    ...f.order,
    paymentStatus: "unpaid"
  });

  assert.equal(result.queued, false);
  assert.equal(f.counts().reads, 0);
});

test("order without CRM consent is skipped", async () => {
  const f = fixture();

  const result = await f.hooks.afterPayment({
    ...f.order,
    communicationConsent: {
      crmConsent: false
    }
  });

  assert.equal(result.queued, false);
  assert.equal(f.counts().reads, 0);
});

test("withdrawn account consent blocks refresh", async () => {
  const f = fixture();

  f.customer.communicationConsent.crmConsent = false;

  const result =
    await f.hooks.afterPayment(f.order);

  assert.equal(result.queued, false);
  assert.equal(f.counts().refreshes, 0);
});

test("inactive customer cannot be refreshed", async () => {
  const f = fixture();

  f.customer.isActive = false;

  const result =
    await f.hooks.afterPayment(f.order);

  assert.equal(result.queued, false);
  assert.equal(f.counts().refreshes, 0);
});

test("cancelled order requests recalculation", async () => {
  const f = fixture();

  const result = await f.hooks.afterCancellation({
    ...f.order,
    status: "cancelled"
  });

  assert.equal(result.queued, true);
  assert.equal(f.counts().refreshes, 1);
});

test("registration queue failure is isolated", async () => {
  const f = fixture();

  f.fail();

  const result =
    await f.hooks.afterRegistration(f.customer);

  assert.equal(
    result.reason,
    "CUSTOMER_ENQUEUE_UNAVAILABLE"
  );
});

test("payment hook database failure is isolated", async () => {
  const f = fixture();

  f.fail();

  const result =
    await f.hooks.afterPayment(f.order);

  assert.equal(
    result.reason,
    "CUSTOMER_ENQUEUE_UNAVAILABLE"
  );
});

test("database remains disconnected", () => {
  assert.equal(mongoose.connection.readyState, 0);
});
