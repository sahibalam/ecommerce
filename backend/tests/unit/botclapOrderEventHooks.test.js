"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");

const {
  createOrderEventHooks
} = require("../../src/services/botclapOrderEventHooks");

const phone = "919876543210";

const order = {
  _id: "a".repeat(24),
  paymentStatus: "paid",
  status: "delivered",
  confirmedAt: new Date(0),

  deliveryAddress: {
    phoneNumber: "+" + phone
  },

  shipment: {
    shippedAt: new Date(1),
    deliveredAt: new Date(2)
  }
};

const types = [
  "order.confirmed",
  "payment.confirmed",
  "order.shipped",
  "order.delivered"
];

async function withTestEnvironment(mode, recipient, fn) {
  const keys = [
    "BOTCLAP_NOTIFICATION_TEST_MODE",
    "BOTCLAP_NOTIFICATION_TEST_RECIPIENT"
  ];

  const previous = keys.map(key => process.env[key]);

  try {
    for (const [index, value] of [
      mode,
      recipient
    ].entries()) {
      if (value === undefined) {
        delete process.env[keys[index]];
      } else {
        process.env[keys[index]] = value;
      }
    }

    return await fn();

  } finally {
    keys.forEach((key, index) => {
      if (previous[index] === undefined) {
        delete process.env[key];
      } else {
        process.env[key] = previous[index];
      }
    });
  }
}

function setup() {
  const calls = [];

  const hooks = createOrderEventHooks({
    enabled: () => true,

    loadSettings: async () => ({
      enabled: true,
      connectionStatus: "connected",
      revision: 1,
      orderConfirmationEnabled: true,
      paymentConfirmationEnabled: true,
      shipmentUpdatesEnabled: true,
      deliveryConfirmationEnabled: true
    }),

    enqueue: async input => {
      calls.push(input);
      return { queued: true };
    }
  });

  return { hooks, calls };
}

test("order event hooks default to no work when disabled", async () => {
  const hooks = createOrderEventHooks({
    enabled: () => false,

    loadSettings: () => {
      throw Error("unexpected read");
    }
  });

  assert.deepEqual(
    await hooks.record(order, ["order.confirmed"]),
    []
  );
});

test("four order events contain references only", async () => {
  await withTestEnvironment("true", phone, async () => {
    const { hooks, calls } = setup();

    await hooks.record(order, types);

    assert.equal(calls.length, 4);

    assert.deepEqual(
      calls.map(value => value.eventType),
      types
    );

    for (const value of calls) {
      assert.deepEqual(
        Object.keys(value).sort(),
        [
          "entityId",
          "eventType",
          "integrationRevision",
          "occurredAt",
          "occurrence"
        ].sort()
      );

      assert.equal(value.entityId, order._id);
      assert.equal(value.integrationRevision, 1);
    }

    await hooks.record(
      { ...order, status: "cancelled" },
      ["order.confirmed"]
    );

    assert.equal(calls.length, 4);
  });
});

test("missing notification test mode fails closed", async () => {
  await withTestEnvironment(undefined, phone, async () => {
    const { hooks, calls } = setup();

    assert.deepEqual(
      await hooks.record(order, types),
      []
    );

    assert.equal(calls.length, 0);
  });
});

test("missing test recipient prevents event enqueue", async () => {
  await withTestEnvironment("true", undefined, async () => {
    const { hooks, calls } = setup();

    assert.deepEqual(
      await hooks.record(order, types),
      []
    );

    assert.equal(calls.length, 0);
  });
});

test("different test recipient prevents event enqueue", async () => {
  await withTestEnvironment(
    "true",
    "919876543211",
    async () => {
      const { hooks, calls } = setup();

      assert.deepEqual(
        await hooks.record(order, types),
        []
      );

      assert.equal(calls.length, 0);
    }
  );
});

test("missing delivery phone prevents event enqueue", async () => {
  await withTestEnvironment("true", phone, async () => {
    const { hooks, calls } = setup();

    assert.deepEqual(
      await hooks.record({
        ...order,
        deliveryAddress: {}
      }, types),
      []
    );

    assert.equal(calls.length, 0);
  });
});

test("invalid test mode prevents event enqueue", async () => {
  await withTestEnvironment("invalid", phone, async () => {
    const { hooks, calls } = setup();

    assert.deepEqual(
      await hooks.record(order, types),
      []
    );

    assert.equal(calls.length, 0);
  });
});
