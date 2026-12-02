"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");

const {
  resolveNotification
} = require("../../src/services/botclapOrderNotificationResolver");

const phone = "919876543210";

const customer = {
  _id: "c",
  role: "customer",
  isActive: true,
  phoneNumber: "+" + phone,
  verifiedPhoneNumber: "+" + phone,
  phoneVerifiedAt: new Date(Date.now() - 1000)
};

const order = {
  _id: "o",
  customerId: "c",
  paymentStatus: "paid",
  status: "confirmed",
  currency: "INR",
  totalPayable: 149999,
  orderNumber: "ORD-1",

  deliveryAddress: {
    recipientName: "Test Customer",
    phoneNumber: customer.phoneNumber
  },

  whatsappOrderUpdates: {
    allowed: true,
    recordedAt: new Date(Date.now() - 1000),
    policyVersion: "v1"
  }
};

const event = {
  entityId: "o",
  eventType: "order.confirmed"
};

function withTestEnvironment(mode, recipient, fn) {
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

    return fn();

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

function controlled(fn) {
  return withTestEnvironment("true", phone, fn);
}

test("minimal authorized notification", () => {
  controlled(() => {
    assert.deepEqual(
      resolveNotification(event, order, customer, true),
      {
        eventType: event.eventType,
        recipient: phone,

        values: {
          customerName: "Test Customer",
          orderNumber: "ORD-1",
          orderAmount: "INR 1499.99"
        }
      }
    );
  });
});

test("unauthorized notification is denied", () => {
  controlled(() => {
    assert.equal(
      resolveNotification(event, order, customer),
      null
    );
  });
});

test("unverified customer phone is denied", () => {
  controlled(() => {
    assert.equal(
      resolveNotification(event, order, {
        ...customer,
        verifiedPhoneNumber: ""
      }, true),
      null
    );
  });
});

test("mismatched delivery phone is denied", () => {
  controlled(() => {
    assert.equal(
      resolveNotification(event, {
        ...order,
        deliveryAddress: {
          ...order.deliveryAddress,
          phoneNumber: "+919876543211"
        }
      }, customer, true),
      null
    );
  });
});

test("missing order update consent is denied", () => {
  controlled(() => {
    assert.equal(
      resolveNotification(event, {
        ...order,
        whatsappOrderUpdates: undefined
      }, customer, true),
      null
    );
  });
});

test("withdrawn order update consent is denied", () => {
  controlled(() => {
    assert.equal(
      resolveNotification(event, {
        ...order,
        whatsappOrderUpdates: {
          ...order.whatsappOrderUpdates,
          allowed: false
        }
      }, customer, true),
      null
    );
  });
});

test("refunded order notification is denied", () => {
  controlled(() => {
    assert.equal(
      resolveNotification(event, {
        ...order,
        paymentStatus: "refunded"
      }, customer, true),
      null
    );
  });
});

test("stale shipment notification is denied", () => {
  controlled(() => {
    assert.equal(
      resolveNotification({
        ...event,
        eventType: "order.shipped"
      }, order, customer, true),
      null
    );
  });
});

test("missing test mode fails closed", () => {
  withTestEnvironment(undefined, phone, () => {
    assert.equal(
      resolveNotification(event, order, customer, true),
      null
    );
  });
});

test("missing test recipient fails closed", () => {
  withTestEnvironment("true", undefined, () => {
    assert.equal(
      resolveNotification(event, order, customer, true),
      null
    );
  });
});

test("different test recipient is denied", () => {
  withTestEnvironment("true", "919876543211", () => {
    assert.equal(
      resolveNotification(event, order, customer, true),
      null
    );
  });
});

test("invalid test mode fails closed", () => {
  withTestEnvironment("invalid", phone, () => {
    assert.equal(
      resolveNotification(event, order, customer, true),
      null
    );
  });
});

test("cross-customer notification is denied", () => {
  controlled(() => {
    assert.equal(
      resolveNotification(event, order, {
        ...customer,
        _id: "another-customer"
      }, true),
      null
    );
  });
});

test("inactive customer notification is denied", () => {
  controlled(() => {
    assert.equal(
      resolveNotification(event, order, {
        ...customer,
        isActive: false
      }, true),
      null
    );
  });
});
