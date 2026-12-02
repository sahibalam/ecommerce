"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");

const {
  createHandler,
  validSecret,
  validInput,
  recipientAllowed,
  presentOrder
} = require("../../src/routes/botclapTracking.routes");

const secret = "a".repeat(64);
const customerId = "b".repeat(24);
const orderId = "c".repeat(24);
const otherCustomerId = "d".repeat(24);
const phone = "919876543210";

const input = {
  integrationId: "e".repeat(24),
  clientId: "f".repeat(24),
  wabaId: "123456789",
  phoneNumber: phone
};

const baseEnv = {
  BOTCLAP_TRACKING_ENABLED: "true",
  BOTCLAP_TRACKING_SHARED_SECRET: secret,
  BOTCLAP_TRACKING_INTEGRATION_ID: input.integrationId,
  BOTCLAP_TRACKING_CLIENT_ID: input.clientId,
  BOTCLAP_TRACKING_WABA_ID: input.wabaId,
  BOTCLAP_TRACKING_TEST_MODE: "true",
  BOTCLAP_TRACKING_TEST_RECIPIENT: phone,
  BOTCLAP_TRACKING_ALLOWED_HOSTS: "tracking.example.com",
  BOTCLAP_TRACKING_PROCESSING_APPROVED: "true",
  BOTCLAP_TRACKING_APPROVED_PURPOSE: "customer_requested_order_tracking",
  BOTCLAP_TRACKING_APPROVED_INTEGRATION_ID: input.integrationId,
  BOTCLAP_TRACKING_APPROVED_CLIENT_ID: input.clientId,
  BOTCLAP_TRACKING_APPROVED_WABA_ID: input.wabaId,
  BOTCLAP_TRACKING_PROCESSING_APPROVED_AT:
    new Date(Date.now() - 60000).toISOString(),
  BOTCLAP_TRACKING_PROCESSING_EXPIRES_AT:
    new Date(Date.now() + 3600000).toISOString(),
  BOTCLAP_TRACKING_POLICY_VERSION: "test-v1",
  BOTCLAP_TRACKING_APPROVAL_REFERENCE: "SYNTHETIC-TEST",
  BOTCLAP_TRACKING_APPROVED_REVISION: "1",
  BOTCLAP_TRACKING_APPROVED_KEY_SHA256: "a".repeat(64)
};

const customer = {
  _id: customerId,
  role: "customer",
  isActive: true,
  phoneNumber: "+" + phone,
  verifiedPhoneNumber: "+" + phone,
  phoneVerifiedAt: new Date(Date.now() - 1000)
};

const order = {
  _id: orderId,
  customerId,
  orderNumber: "TEST-ORDER-001",
  status: "shipped",
  paymentStatus: "paid",
  totalPayable: 129900,
  currency: "INR",
  createdAt: new Date("2026-11-01T10:00:00Z"),
  deliveryAddress: {
    phoneNumber: "+" + phone,
    addressLine1: "PRIVATE ADDRESS"
  },
  internalNote: "PRIVATE ADMIN NOTE",
  paymentId: "PRIVATE PAYMENT ID",
  shipment: {
    courier: "Test Courier",
    awbNumber: "TESTAWB123",
    trackingUrl: "https://tracking.example.com/TESTAWB123",
    shippedAt: new Date("2026-11-02T10:00:00Z"),
    deliveredAt: null,
    internalNote: "PRIVATE SHIPMENT NOTE"
  }
};

function matches(record, filter) {
  return Object.entries(filter).every(([key, expected]) => {
    const actual = key.split(".").reduce(
      (value, part) => value?.[part],
      record
    );

    if (expected &&
        typeof expected === "object" &&
        !(expected instanceof Date)) {
      return Object.entries(expected).every(([op, value]) => {
        if (op === "$gt") return actual > value;
        if (op === "$lte") return actual <= value;
        throw new Error("Unsupported filter: " + op);
      });
    }

    return actual === expected;
  });
}

function query(records, calls, single = false) {
  let result = [...records];

  return {
    select(value) {
      calls.projection = value;
      return this;
    },

    limit(value) {
      calls.limit = value;
      result = result.slice(0, value);
      return this;
    },

    sort(value) {
      calls.sort = value;

      result.sort((a, b) =>
        new Date(b.createdAt) - new Date(a.createdAt) ||
        String(b._id).localeCompare(String(a._id))
      );

      return this;
    },

    maxTimeMS(value) {
      calls.timeout = value;
      return this;
    },

    async lean() {
      return single ? result[0] || null : result;
    }
  };
}

async function run(options = {}) {
  const action = options.action || "latest";
  const env = { ...baseEnv, ...options.env };

  const calls = {
    database: 0,
    binding: 0,
    customerFind: 0,
    customerRecheck: 0,
    orderFind: 0,
    customerQuery: {},
    orderQuery: {},
    recheckQuery: {}
  };

  const customers = options.customers ?? [customer];
  const orders = options.orders ?? [order];

  const CustomerModel = {
    find(filter) {
      calls.customerFind++;

      if (calls.customerFind > 1) {
        calls.customerRecheck++;
        calls.recheckFilter = filter;

        const current = options.recheckCustomers ?? customers;

        return query(
          current.filter(c => matches(c, filter)),
          calls.recheckQuery
        );
      }
      calls.customerFilter = filter;

      return query(
        customers.filter(c => matches(c, filter)),
        calls.customerQuery
      );
    },

    findOne(filter) {
      calls.customerRecheck++;
      calls.recheckFilter = filter;

      const current = options.recheckCustomers ?? customers;

      return query(
        current.filter(c => matches(c, filter)),
        calls.recheckQuery,
        true
      );
    }
  };

  const OrderModel = {
    find(filter) {
      calls.orderFind++;
      calls.orderFilter = filter;

      return query(
        orders.filter(o => matches(o, filter)),
        calls.orderQuery
      );
    }
  };

  const handler = createHandler(action, {
    rateLimiter: async () => {
      calls.rateLimiter = (calls.rateLimiter || 0) + 1;
      if (options.rateLimitFailure) {
        throw Error("SIMULATED_RATE_LIMIT_FAILURE");
      }
      return options.rateLimitResult ?? { allowed: true };
    },
    env,

    async ensureDatabase() {
      calls.database++;

      if (options.databaseFailure) {
        throw new Error("Simulated database failure");
      }
    },

    async binding() {
      calls.binding++;

      if (options.bindingUnavailable) return null;

      if (options.revokeBinding &&
          calls.binding > 1) return null;

      if (calls.binding > 1 && options.changeApproval) {
        env.BOTCLAP_TRACKING_APPROVAL_REFERENCE = "CHANGED";
      }

      if (calls.binding > 1 && options.revokeApproval) {
        env.BOTCLAP_TRACKING_PROCESSING_APPROVED = "false";
      }

      if (calls.binding > 1 && options.expireApproval) {
        env.BOTCLAP_TRACKING_PROCESSING_EXPIRES_AT =
          new Date(Date.now() - 1000).toISOString();
      }

      return {
        enabled: true,
        revision: options.bindingRevision ?? 1,
        ownerAuthorization:
          options.ownerAuthorizationDisabled ||
          (options.revokeOwnerAuthorization &&
            calls.binding > 1)
            ? null
            : {
                revision:
                  options.changeOwnerAuthorization &&
                  calls.binding > 1 ? 2 : 1,
                integrationId: input.integrationId,
                clientId: input.clientId,
                wabaId: input.wabaId,
                settingsRevision: 1,
                authorizedAt: 1000,
                authorizedBy: "a".repeat(24),
                fingerprint: "b".repeat(64)
              }
      };
    },

    CustomerModel,
    OrderModel
  });

  const request = {
    body: Object.hasOwn(options, "body")
      ? options.body
      : action === "details"
        ? { ...input, orderId }
        : { ...input },

    get(name) {
      if (name.toLowerCase() !== "authorization") {
        return undefined;
      }

      return Object.hasOwn(options, "authorization")
        ? options.authorization
        : "Bearer " + secret;
    },

    is(type) {
      return options.invalidContentType
        ? false
        : type === "application/json";
    }
  };

  const response = {
    statusCode: 200,
    headers: {},
    body: undefined,

    set(name, value) {
      this.headers[name.toLowerCase()] = value;
      return this;
    },

    status(value) {
      this.statusCode = value;
      return this;
    },

    json(value) {
      this.body = value;
      return this;
    }
  };

  await handler(request, response);

  return {
    status: response.statusCode,
    body: response.body,
    headers: response.headers,
    calls
  };
}

function denied(result, status, code) {
  assert.equal(result.status, status);

  assert.deepEqual(result.body, {
    success: false,
    authorized: false,
    code
  });

  assert.equal(
    result.headers["cache-control"],
    "no-store"
  );
}

test("shared secret validation is strict", () => {
  assert.equal(validSecret("Bearer " + secret, secret), true);
  assert.equal(validSecret("Bearer wrong", secret), false);
  assert.equal(validSecret(secret, secret), false);
  assert.equal(validSecret(undefined, secret), false);
  assert.equal(validSecret("Bearer " + secret, ""), false);
});

test("strict tracking request schema", () => {
  assert.equal(validInput(input, "latest"), true);
  assert.equal(validInput(input, "orders"), true);
  assert.equal(validInput(input, "details"), false);

  assert.equal(
    validInput({ ...input, orderId }, "details"),
    true
  );

  for (const body of [
    null,
    [],
    { ...input, extra: true },
    { ...input, phoneNumber: "123" },
    { ...input, phoneNumber: "+" + phone },
    { ...input, clientId: "invalid" },
    { ...input, wabaId: 123456789 },
    { ...input, orderId }
  ]) {
    assert.equal(validInput(body, "latest"), false);
  }
});

test("disabled tracking never accesses database", async () => {
  const result = await run({
    env: { BOTCLAP_TRACKING_ENABLED: "false" }
  });

  denied(result, 503, "TRACKING_DISABLED");
  assert.equal(result.calls.database, 0);
});

test("missing authorization is rejected", async () => {
  const result = await run({ authorization: undefined });

  denied(result, 401, "UNAUTHORIZED");
  assert.equal(result.calls.database, 0);
});

test("incorrect authorization is rejected", async () => {
  const result = await run({
    authorization: "Bearer incorrect"
  });

  denied(result, 401, "UNAUTHORIZED");
  assert.equal(result.calls.database, 0);
});

test("incorrect content type is rejected", async () => {
  const result = await run({ invalidContentType: true });

  denied(result, 415, "INVALID_CONTENT_TYPE");
  assert.equal(result.calls.database, 0);
});

test("unexpected request fields are rejected", async () => {
  const result = await run({
    body: { ...input, customerId }
  });

  denied(result, 400, "INVALID_REQUEST");
  assert.equal(result.calls.database, 0);
});

test("cross-tenant integration ID is rejected", async () => {
  const result = await run({
    body: { ...input, integrationId: "1".repeat(24) }
  });

  denied(result, 403, "ACCESS_DENIED");
  assert.equal(result.calls.database, 0);
});

test("cross-tenant client ID is rejected", async () => {
  const result = await run({
    body: { ...input, clientId: "2".repeat(24) }
  });

  denied(result, 403, "ACCESS_DENIED");
  assert.equal(result.calls.database, 0);
});

test("cross-tenant WABA ID is rejected", async () => {
  const result = await run({
    body: { ...input, wabaId: "999999999" }
  });

  denied(result, 403, "ACCESS_DENIED");
  assert.equal(result.calls.database, 0);
});

test("unauthorized test recipient is rejected", async () => {
  const result = await run({
    body: { ...input, phoneNumber: "919876543211" }
  });

  denied(result, 403, "ACCESS_DENIED");
  assert.equal(result.calls.database, 0);
});

test("missing test mode fails closed", () => {
  assert.equal(recipientAllowed(phone, {}), false);

  assert.equal(recipientAllowed(phone, {
    BOTCLAP_TRACKING_TEST_MODE: "invalid"
  }), false);

  assert.equal(recipientAllowed(phone, {
    BOTCLAP_TRACKING_TEST_MODE: "true"
  }), false);
});

test("unavailable credential binding is rejected", async () => {
  const result = await run({ bindingUnavailable: true });

  denied(result, 503, "TRACKING_BINDING_UNAVAILABLE");
  assert.equal(result.calls.customerFind, 0);
  assert.equal(result.calls.orderFind, 0);
});

test("unregistered customer is rejected", async () => {
  const result = await run({ customers: [] });

  denied(result, 403, "ACCESS_DENIED");
  assert.equal(result.calls.orderFind, 0);
});

test("unverified customer phone is rejected", async () => {
  const result = await run({
    customers: [{
      ...customer,
      verifiedPhoneNumber: null,
      phoneVerifiedAt: null
    }]
  });

  denied(result, 403, "ACCESS_DENIED");
  assert.equal(result.calls.orderFind, 0);
});

test("changed customer phone is rejected", async () => {
  const result = await run({
    customers: [{
      ...customer,
      verifiedPhoneNumber: "+919876543211"
    }]
  });

  denied(result, 403, "ACCESS_DENIED");
  assert.equal(result.calls.orderFind, 0);
});

test("inactive customer is rejected", async () => {
  const result = await run({
    customers: [{ ...customer, isActive: false }]
  });

  denied(result, 403, "ACCESS_DENIED");
  assert.equal(result.calls.orderFind, 0);
});

test("non-customer role is rejected", async () => {
  const result = await run({
    customers: [{ ...customer, role: "admin" }]
  });

  denied(result, 403, "ACCESS_DENIED");
  assert.equal(result.calls.orderFind, 0);
});

test("future phone verification date is rejected", async () => {
  const result = await run({
    customers: [{
      ...customer,
      phoneVerifiedAt: new Date(Date.now() + 60000)
    }]
  });

  denied(result, 403, "ACCESS_DENIED");
});

test("duplicate verified customers are rejected", async () => {
  const result = await run({
    customers: [
      customer,
      { ...customer, _id: otherCustomerId }
    ]
  });

  denied(result, 403, "ACCESS_DENIED");
  assert.equal(result.calls.orderFind, 0);
});

test("authorized latest order returns minimal information", async () => {
  const result = await run();

  assert.equal(result.status, 200);
  assert.equal(result.body.success, true);
  assert.equal(result.body.authorized, true);
  assert.equal(result.body.orders.length, 1);

  const returned = result.body.orders[0];

  assert.equal(returned.orderId, orderId);
  assert.equal(returned.orderStatus, "shipped");
  assert.equal(returned.totalPayablePaise, 129900);
  assert.equal(returned.shipment.awbNumber, "TESTAWB123");
  assert.equal(result.calls.orderQuery.limit, 1);
  assert.equal(result.calls.binding, 3);
  assert.equal(result.calls.customerRecheck, 1);
  assert.equal(result.headers["cache-control"], "no-store");
});

test("sensitive order information is never returned", async () => {
  const result = await run();
  const serialized = JSON.stringify(result.body);

  for (const value of [
    "PRIVATE ADDRESS",
    "PRIVATE ADMIN NOTE",
    "PRIVATE PAYMENT ID",
    "PRIVATE SHIPMENT NOTE",
    "deliveryAddress",
    "internalNote",
    "paymentId",
    "customerId"
  ]) {
    assert.equal(serialized.includes(value), false);
  }
});

test("another customer's order is not disclosed", async () => {
  const result = await run({
    orders: [{ ...order, customerId: otherCustomerId }]
  });

  assert.equal(result.status, 200);
  assert.deepEqual(result.body.orders, []);
});

test("guest order is not disclosed", async () => {
  const result = await run({
    orders: [{ ...order, customerId: null }]
  });

  assert.equal(result.status, 200);
  assert.deepEqual(result.body.orders, []);
});

test("different delivery phone order is not disclosed", async () => {
  const result = await run({
    orders: [{
      ...order,
      deliveryAddress: {
        phoneNumber: "+919876543211"
      }
    }]
  });

  assert.equal(result.status, 200);
  assert.deepEqual(result.body.orders, []);
});

test("authorized order details are returned", async () => {
  const result = await run({ action: "details" });

  assert.equal(result.status, 200);
  assert.equal(result.body.orders[0].orderId, orderId);
  assert.equal(result.calls.orderFilter._id, orderId);
  assert.equal(result.calls.orderFilter.customerId, customerId);
});

test("cross-customer order details are not disclosed", async () => {
  const result = await run({
    action: "details",
    orders: [{ ...order, customerId: otherCustomerId }]
  });

  denied(result, 404, "ORDER_NOT_FOUND");
});

test("order history is restricted to ten newest orders", async () => {
  const orders = Array.from({ length: 15 }, (_, i) => ({
    ...order,
    _id: (i + 1).toString(16).padStart(24, "0"),
    createdAt: new Date(1700000000000 + i * 1000)
  }));

  const result = await run({
    action: "orders",
    orders
  });

  assert.equal(result.status, 200);
  assert.equal(result.body.orders.length, 10);
  assert.equal(result.calls.orderQuery.limit, 10);

  assert.deepEqual(
    result.calls.orderQuery.sort,
    { createdAt: -1, _id: -1 }
  );

  assert.equal(result.body.orders[0].orderId, orders[14]._id);
  assert.equal(result.body.orders[9].orderId, orders[5]._id);
});

test("customer verification revoked during request is denied", async () => {
  const result = await run({
    recheckCustomers: [{
      ...customer,
      verifiedPhoneNumber: null,
      phoneVerifiedAt: null
    }]
  });

  denied(result, 403, "ACCESS_DENIED");
  assert.equal(result.calls.orderFind, 1);
  assert.equal(result.calls.customerRecheck, 1);
});

test("credential binding revoked during request is denied", async () => {
  const result = await run({ revokeBinding: true });

  denied(result, 403, "ACCESS_DENIED");
  assert.equal(result.calls.binding, 2);
});

test("unsafe tracking URL is omitted without hiding order", async () => {
  const result = await run({
    orders: [{
      ...order,
      shipment: {
        ...order.shipment,
        trackingUrl: "https://unapproved.example.com/track"
      }
    }]
  });

  assert.equal(result.status, 200);
  assert.equal(result.body.orders[0].shipment.trackingUrl, null);
  assert.equal(result.body.orders[0].shipment.awbNumber, "TESTAWB123");
});

test("unshipped orders do not expose shipment information", () => {
  for (const status of [
    "confirmed", "processing", "packed", "cancelled"
  ]) {
    const result = presentOrder(
      { ...order, status },
      baseEnv
    );

    assert.equal(result.shipment, null);
  }
});

test("invalid stored order information fails closed", async () => {
  for (const invalid of [
    { status: "unknown" },
    { paymentStatus: "pending" },
    { currency: "USD" },
    { totalPayable: -1 },
    { totalPayable: 1.5 }
  ]) {
    const result = await run({
      orders: [{ ...order, ...invalid }]
    });

    denied(result, 503, "TRACKING_UNAVAILABLE");
  }
});

test("database failure returns generic error", async () => {
  const result = await run({ databaseFailure: true });

  denied(result, 503, "TRACKING_UNAVAILABLE");
  assert.equal(result.calls.orderFind, 0);

  assert.equal(
    JSON.stringify(result.body).includes(
      "Simulated database failure"
    ),
    false
  );
});

test("missing processing approval blocks database access", async () => {
  const result = await run({
    env: {
      BOTCLAP_TRACKING_PROCESSING_APPROVED: undefined
    }
  });

  denied(result, 403, "TRACKING_PROCESSING_NOT_APPROVED");
  assert.equal(result.calls.database, 0);
});

test("disabled processing approval blocks database access", async () => {
  const result = await run({
    env: {
      BOTCLAP_TRACKING_PROCESSING_APPROVED: "false"
    }
  });

  denied(result, 403, "TRACKING_PROCESSING_NOT_APPROVED");
  assert.equal(result.calls.database, 0);
});

test("incorrect processing purpose blocks database access", async () => {
  const result = await run({
    env: {
      BOTCLAP_TRACKING_APPROVED_PURPOSE: "marketing"
    }
  });

  denied(result, 403, "TRACKING_PROCESSING_NOT_APPROVED");
  assert.equal(result.calls.database, 0);
});

test("approval for another tenant is rejected", async () => {
  const result = await run({
    env: {
      BOTCLAP_TRACKING_APPROVED_CLIENT_ID: "1".repeat(24)
    }
  });

  denied(result, 403, "TRACKING_PROCESSING_NOT_APPROVED");
  assert.equal(result.calls.database, 0);
});

test("expired processing approval is rejected", async () => {
  const result = await run({
    env: {
      BOTCLAP_TRACKING_PROCESSING_EXPIRES_AT:
        new Date(Date.now() - 1000).toISOString()
    }
  });

  denied(result, 403, "TRACKING_PROCESSING_NOT_APPROVED");
  assert.equal(result.calls.database, 0);
});

test("bound settings revision must match approval", async () => {
  const result = await run({ bindingRevision: 2 });

  denied(result, 503, "TRACKING_BINDING_UNAVAILABLE");
  assert.equal(result.calls.customerFind, 0);
  assert.equal(result.calls.orderFind, 0);
});

test("approval changed during request prevents disclosure", async () => {
  const result = await run({ changeApproval: true });

  denied(result, 403, "ACCESS_DENIED");
  assert.equal(result.calls.orderFind, 1);
});

test("approval revoked during request prevents disclosure", async () => {
  const result = await run({ revokeApproval: true });

  denied(result, 403, "ACCESS_DENIED");
});

test("approval expiry during request prevents disclosure", async () => {
  const result = await run({ expireApproval: true });

  denied(result, 403, "ACCESS_DENIED");
});

test("duplicate customer appearing during request is denied", async () => {
  const result = await run({
    recheckCustomers: [
      customer,
      { ...customer, _id: otherCustomerId }
    ]
  });

  denied(result, 403, "ACCESS_DENIED");
  assert.equal(result.calls.customerRecheck, 1);
  assert.equal(result.calls.recheckQuery.limit, 2);
});

test("customer identity replacement prevents disclosure", async () => {
  const result = await run({
    recheckCustomers: [
      { ...customer, _id: otherCustomerId }
    ]
  });

  denied(result, 403, "ACCESS_DENIED");
});

test("all tracking actions require processing approval", async () => {
  for (const action of ["latest", "orders", "details"]) {
    const result = await run({
      action,
      env: {
        BOTCLAP_TRACKING_PROCESSING_APPROVED: "false"
      }
    });

    denied(result, 403, "TRACKING_PROCESSING_NOT_APPROVED");
    assert.equal(result.calls.database, 0);
  }
});

test("distributed rate limit blocks customer and order queries", async () => {
  const result = await run({
    rateLimitResult: {
      allowed: false,
      unavailable: false,
      retryAfter: 30
    }
  });

  denied(result, 429, "TRACKING_RATE_LIMIT");

  assert.equal(result.calls.rateLimiter, 1);
  assert.equal(result.calls.binding, 0);
  assert.equal(result.calls.customerFind, 0);
  assert.equal(result.calls.orderFind, 0);
});

test("distributed rate limiter unavailable fails closed", async () => {
  const result = await run({
    rateLimitResult: {
      allowed: false,
      unavailable: true
    }
  });

  denied(result, 503, "TRACKING_UNAVAILABLE");

  assert.equal(result.calls.binding, 0);
  assert.equal(result.calls.customerFind, 0);
  assert.equal(result.calls.orderFind, 0);
});

test("invalid processing approval never consumes distributed counters", async () => {
  const result = await run({
    env: {
      BOTCLAP_TRACKING_PROCESSING_APPROVED: "false"
    }
  });

  denied(result, 403, "TRACKING_PROCESSING_NOT_APPROVED");

  assert.equal(result.calls.rateLimiter || 0, 0);
  assert.equal(result.calls.database, 0);
});

test("distributed rate limit protects all three tracking actions", async () => {
  for (const action of ["latest", "orders", "details"]) {
    const result = await run({
      action,
      rateLimitResult: {
        allowed: false,
        unavailable: false,
        retryAfter: 20
      }
    });

    denied(result, 429, "TRACKING_RATE_LIMIT");

    assert.equal(result.calls.customerFind, 0);
    assert.equal(result.calls.orderFind, 0);
  }
});

test("successful tracking request consumes distributed allowance", async () => {
  const result = await run();

  assert.equal(result.status, 200);
  assert.equal(result.calls.rateLimiter, 1);
});

test("disabled owner authorization blocks order lookup", async () => {
  const result = await run({
    ownerAuthorizationDisabled: true
  });

  denied(result, 503, "TRACKING_BINDING_UNAVAILABLE");
  assert.equal(result.calls.orderFind, 0);
});

test("owner revocation prevents order disclosure", async () => {
  const result = await run({
    revokeOwnerAuthorization: true
  });

  denied(result, 403, "ACCESS_DENIED");
});

test("changed owner authorization prevents disclosure", async () => {
  const result = await run({
    changeOwnerAuthorization: true
  });

  denied(result, 403, "ACCESS_DENIED");
});
