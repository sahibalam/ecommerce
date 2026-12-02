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


const ownerEnv = { BOTCLAP_TRACKING_AUTHORIZATION_MODE: "owner_v1" };
for (const key of Object.keys(baseEnv)) if (/TRACKING_(APPROVED_|PROCESSING_|POLICY_VERSION|APPROVAL_REFERENCE)/.test(key)) ownerEnv[key]=undefined;
for (const action of ["latest","orders","details"]) test("owner mode without manual approval: "+action,async()=>{
 const r=await run({action,env:ownerEnv,bindingRevision:99}); assert.equal(r.status,200); assert.equal(r.body.authorized,true); assert.equal(r.calls.binding,3);
});
for (const [name,options,status] of [
 ["disabled permission",{ownerAuthorizationDisabled:true},503],
 ["revoked permission",{revokeOwnerAuthorization:true},403],
 ["changed permission",{changeOwnerAuthorization:true},403],
 ["unverified customer",{customers:[{...customer,phoneVerifiedAt:null}]},403],
 ["customer revoked",{recheckCustomers:[]},403],
 ["wrong tenant",{body:{...input,wabaId:"999999999"}},403],
 ["wrong recipient",{body:{...input,phoneNumber:"919999999999"}},403],
 ["rate limit",{rateLimitResult:{allowed:false,retryAfter:30}},429],
 ["wrong secret",{authorization:"Bearer wrong"},401]
]) test("owner mode rejects "+name,async()=>{const r=await run({...options,env:ownerEnv});assert.equal(r.status,status);assert.equal(r.body.authorized,false);assert.equal(r.body.orders,undefined);});


// PHASE 13G.33C.3 GENERAL MODE ISOLATION

const generalEnv = {
  ...ownerEnv,
  BOTCLAP_TRACKING_TEST_MODE: "false",
  BOTCLAP_TRACKING_TEST_RECIPIENT: undefined,
  BOTCLAP_TRACKING_PROCESSING_APPROVED: "false"
};

const phoneB = "919876543211";

const customerB = {
  ...customer,
  _id: otherCustomerId,
  phoneNumber: "+" + phoneB,
  verifiedPhoneNumber: "+" + phoneB
};

const orderA2 = {
  ...order,
  _id: "1".repeat(24),
  orderNumber: "SYNTHETIC-A-002",
  createdAt: new Date("2026-11-03T10:00:00Z")
};

const orderB = {
  ...order,
  _id: "2".repeat(24),
  customerId: customerB._id,
  orderNumber: "SYNTHETIC-B-001",
  createdAt: new Date("2026-11-04T10:00:00Z"),
  deliveryAddress: {
    phoneNumber: "+" + phoneB
  }
};

const orderB2 = {
  ...orderB,
  _id: "3".repeat(24),
  orderNumber: "SYNTHETIC-B-002",
  createdAt: new Date("2026-11-05T10:00:00Z")
};

const mismatchedOrder = {
  ...orderA2,
  _id: "4".repeat(24),
  deliveryAddress: {
    phoneNumber: "+" + phoneB
  },
  createdAt: new Date("2026-11-06T10:00:00Z")
};

const guestOrder = {
  ...order,
  _id: "5".repeat(24),
  customerId: null,
  createdAt: new Date("2026-11-07T10:00:00Z")
};

const generalCustomers = [
  customer,
  customerB
];

const generalOrders = [
  order,
  orderA2,
  orderB,
  orderB2,
  mismatchedOrder,
  guestOrder
];

async function generalRun(options = {}) {

  const action = options.action || "latest";

  return run({
    customers: generalCustomers,
    orders: generalOrders,
    ...options,
    env: {
      ...generalEnv,
      ...options.env
    },
    body: options.body || {
      ...input,
      phoneNumber: options.phone || phone,
      ...(action === "details"
        ? { orderId: options.requestedOrderId || orderId }
        : {})
    }
  });
}

function assertGeneralOrders(result, expectedIds) {

  assert.equal(result.status, 200);
  assert.equal(result.body.success, true);
  assert.equal(result.body.authorized, true);

  assert.deepEqual(
    result.body.orders.map(o => o.orderId),
    expectedIds
  );

  assert.equal(
    result.headers["cache-control"],
    "no-store"
  );
}

function assertGeneralDenied(result, status) {

  assert.equal(result.status, status);
  assert.equal(result.body.success, false);
  assert.equal(result.body.authorized, false);
  assert.equal(result.body.orders, undefined);

  assert.equal(
    result.headers["cache-control"],
    "no-store"
  );
}

test("general mode: customer A latest order", async () => {
  assertGeneralOrders(
    await generalRun(),
    [orderA2._id]
  );
});

test("general mode: customer B latest order", async () => {
  assertGeneralOrders(
    await generalRun({ phone: phoneB }),
    [orderB2._id]
  );
});

test("general mode: customer A order history isolated", async () => {
  assertGeneralOrders(
    await generalRun({ action: "orders" }),
    [orderA2._id, order._id]
  );
});

test("general mode: customer B order history isolated", async () => {
  assertGeneralOrders(
    await generalRun({
      action: "orders",
      phone: phoneB
    }),
    [orderB2._id, orderB._id]
  );
});

test("general mode: customer A own order details", async () => {
  assertGeneralOrders(
    await generalRun({
      action: "details",
      requestedOrderId: order._id
    }),
    [order._id]
  );
});

test("general mode: customer B own order details", async () => {
  assertGeneralOrders(
    await generalRun({
      action: "details",
      phone: phoneB,
      requestedOrderId: orderB._id
    }),
    [orderB._id]
  );
});

test("general mode: customer A cannot access B order", async () => {
  assertGeneralDenied(
    await generalRun({
      action: "details",
      requestedOrderId: orderB._id
    }),
    404
  );
});

test("general mode: customer B cannot access A order", async () => {
  assertGeneralDenied(
    await generalRun({
      action: "details",
      phone: phoneB,
      requestedOrderId: order._id
    }),
    404
  );
});

test("general mode: guest order cannot be accessed", async () => {
  assertGeneralDenied(
    await generalRun({
      action: "details",
      requestedOrderId: guestOrder._id
    }),
    404
  );
});

test("general mode: mismatched delivery phone blocked", async () => {
  assertGeneralDenied(
    await generalRun({
      action: "details",
      requestedOrderId: mismatchedOrder._id
    }),
    404
  );
});

test("general mode: unknown customer denied", async () => {
  assertGeneralDenied(
    await generalRun({
      phone: "919876543212"
    }),
    403
  );
});

test("general mode: unverified customer denied", async () => {
  assertGeneralDenied(
    await generalRun({
      phone: phoneB,
      customers: [
        customer,
        {
          ...customerB,
          verifiedPhoneNumber: null,
          phoneVerifiedAt: null
        }
      ]
    }),
    403
  );
});

test("general mode: inactive customer denied", async () => {
  assertGeneralDenied(
    await generalRun({
      phone: phoneB,
      customers: [
        customer,
        { ...customerB, isActive: false }
      ]
    }),
    403
  );
});

test("general mode: duplicate verified identity denied", async () => {
  assertGeneralDenied(
    await generalRun({
      customers: [
        ...generalCustomers,
        {
          ...customer,
          _id: "6".repeat(24)
        }
      ]
    }),
    403
  );
});

test("general mode: customer verification revoked", async () => {
  assertGeneralDenied(
    await generalRun({
      recheckCustomers: [customerB]
    }),
    403
  );
});

test("general mode: owner permission disabled", async () => {
  assertGeneralDenied(
    await generalRun({
      ownerAuthorizationDisabled: true
    }),
    503
  );
});

test("general mode: owner permission revoked", async () => {
  assertGeneralDenied(
    await generalRun({
      revokeOwnerAuthorization: true
    }),
    403
  );
});

test("general mode: incorrect tenant denied", async () => {
  assertGeneralDenied(
    await generalRun({
      body: {
        ...input,
        wabaId: "999999999"
      }
    }),
    403
  );
});

test("general mode: invalid shared secret denied", async () => {
  assertGeneralDenied(
    await generalRun({
      authorization: "Bearer incorrect"
    }),
    401
  );
});

test("general mode: private information excluded", async () => {

  const result = await generalRun({
    action: "orders"
  });

  assertGeneralOrders(
    result,
    [orderA2._id, order._id]
  );

  const serialized = JSON.stringify(result.body);

  for (const forbidden of [
    "PRIVATE ADDRESS",
    "PRIVATE ADMIN NOTE",
    "PRIVATE PAYMENT ID",
    "PRIVATE SHIPMENT NOTE",
    "deliveryAddress",
    "customerId",
    "internalNote",
    "paymentId",
    phone,
    phoneB,
    orderB._id,
    orderB2._id
  ]) {
    assert.equal(
      serialized.includes(forbidden),
      false,
      "Unexpected private information"
    );
  }
});
