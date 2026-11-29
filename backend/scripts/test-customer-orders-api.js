const assert = require("node:assert/strict");
const mongoose = require("mongoose");
const request = require("supertest");

const app = require("../src/app");
const env = require("../src/config/env");

const {
  connectDatabase
} = require("../src/config/database");

const getCustomerAuthConfig = require(
  "../src/config/customerAuth"
);

const {
  createCustomerSession,
  revokeCustomerSession
} = require("../src/services/customerSessionService");

const Customer = require("../src/models/Customer");
const Order = require("../src/models/Order");

const testOrderId = "6b0bf637513d7d30534c7986";

const temporarySessions = [];

let passed = 0;
let skipped = 0;

function pass(message) {
  passed++;
  console.log("PASS:", message);
}

function skip(message) {
  skipped++;
  console.log("SKIP:", message);
}

async function createSession(customer) {
  const session = await createCustomerSession(customer);

  temporarySessions.push({
    customerId: String(customer._id),
    sessionId: session.sessionId
  });

  return session;
}

async function run() {
  await connectDatabase();

  assert.equal(
    mongoose.connection.name,
    "beauty_ecommerce_dev",
    "Safety check: development database required"
  );

  console.log("DEVELOPMENT DATABASE VERIFIED");

  const prefix =
    `/api/${env.API_VERSION}/customer/orders`;

  const origin = env.CUSTOMER_CORS_ORIGINS[0];

  assert.ok(origin, "Customer origin not configured");

  const cookieName =
    getCustomerAuthConfig().cookies.accessTokenName;

  const testOrder = await Order.findById(
    testOrderId
  ).lean();

  assert.ok(testOrder, "Test order not found");
  assert.ok(testOrder.customerId);
  assert.equal(testOrder.status, "shipped");
  assert.equal(testOrder.paymentStatus, "paid");

  const owner = await Customer.findOne({
    _id: testOrder.customerId,
    isActive: true,
    role: "customer"
  }).lean();

  assert.ok(owner, "Active order owner not found");

  const ownerSession = await createSession(owner);

  const ownerCookie =
    `${cookieName}=${ownerSession.accessToken}`;

  function authenticatedGet(path) {
    return request(app)
      .get(path)
      .set("Origin", origin)
      .set("Cookie", ownerCookie);
  }

  console.log("\n===== UNAUTHENTICATED REQUESTS =====");

  await request(app)
    .get(prefix)
    .set("Origin", origin)
    .expect(401);

  pass("Unauthenticated order list blocked");

  await request(app)
    .get(`${prefix}/${testOrderId}`)
    .set("Origin", origin)
    .expect(401);

  pass("Unauthenticated order details blocked");

  console.log("\n===== AUTHENTICATED ORDER LIST =====");

  const list = await authenticatedGet(prefix)
    .expect(200);

  assert.equal(list.body.success, true);
  assert.ok(Array.isArray(list.body.data.items));

  assert.match(
    list.headers["cache-control"] || "",
    /no-store/
  );

  const expectedCount = await Order.countDocuments({
    customerId: owner._id
  });

  assert.equal(
    list.body.data.pagination.total,
    expectedCount
  );

  for (const item of list.body.data.items) {
    const owned = await Order.exists({
      _id: item.id,
      customerId: owner._id
    });

    assert.ok(owned, "Unowned order exposed");
  }

  pass("Authenticated order list");
  pass("Order list ownership verified");
  pass("Private response cache disabled");

  console.log(
    "Customer total orders:",
    list.body.data.pagination.total
  );

  console.log("\n===== PAGINATION =====");

  const paginated = await authenticatedGet(
    `${prefix}?page=1&limit=1`
  ).expect(200);

  assert.equal(
    paginated.body.data.pagination.limit,
    1
  );

  assert.equal(
    paginated.body.data.items.length,
    1
  );

  pass("Explicit pagination");

  console.log("\n===== OWN ORDER DETAILS =====");

  const response = await authenticatedGet(
    `${prefix}/${testOrderId}`
  ).expect(200);

  assert.equal(response.body.success, true);

  const detail = response.body.data.order;

  assert.equal(detail.id, testOrderId);
  assert.equal(detail.status, "shipped");
  assert.equal(detail.paymentStatus, "paid");

  assert.equal(
    detail.totalPayable,
    testOrder.totalPayable
  );

  assert.equal(
    detail.shipment.awbNumber,
    testOrder.shipment.awbNumber
  );

  assert.equal(
    detail.shipment.courier,
    testOrder.shipment.courier
  );

  assert.ok(Array.isArray(detail.items));
  assert.ok(Array.isArray(detail.timeline));
  assert.ok(detail.deliveryAddress);

  assert.match(
    response.headers["cache-control"] || "",
    /no-store/
  );

  pass("Own order details accessible");
  pass("Historical order amount preserved");
  pass("Shipment details verified");
  pass("Delivery address available");
  pass("Order timeline available");

  console.log("\n===== RESPONSE PRIVACY =====");

  const forbiddenKeys = new Set([
    "customerId",
    "adminId",
    "note",
    "paymentAttemptId",
    "checkoutReservationId",
    "razorpayOrderId",
    "razorpayPaymentId",
    "razorpaySignature",
    "refreshTokenHash",
    "passwordHash"
  ]);

  function verifyPrivacy(value) {
    if (!value || typeof value !== "object") {
      return;
    }

    for (const [key, child] of Object.entries(value)) {
      assert.equal(
        forbiddenKeys.has(key),
        false,
        `Private field exposed: ${key}`
      );

      verifyPrivacy(child);
    }
  }

  verifyPrivacy(list.body);
  verifyPrivacy(response.body);

  pass("Internal information not exposed");

  console.log("\n===== INVALID INPUT SECURITY =====");

  await authenticatedGet(
    `${prefix}/invalid-id`
  ).expect(400);

  pass("Invalid order ID rejected");

  await authenticatedGet(
    `${prefix}?page=0`
  ).expect(400);

  pass("Invalid page rejected");

  await authenticatedGet(
    `${prefix}?limit=51`
  ).expect(400);

  pass("Excessive pagination rejected");

  await authenticatedGet(
    `${prefix}?customerId=${owner._id}`
  ).expect(400);

  pass("Customer ID injection rejected");

  const missingId =
    String(new mongoose.Types.ObjectId());

  await authenticatedGet(
    `${prefix}/${missingId}`
  ).expect(404);

  pass("Nonexistent order returns 404");

  console.log("\n===== GUEST ORDER SECURITY =====");

  const guestOrder = await Order.findOne({
    customerId: null
  }).select("_id").lean();

  if (guestOrder) {
    await authenticatedGet(
      `${prefix}/${guestOrder._id}`
    ).expect(404);

    pass("Guest order access blocked");
  } else {
    skip("No guest order available");
  }

  console.log("\n===== CROSS-CUSTOMER SECURITY =====");

  const anotherCustomer = await Customer.findOne({
    _id: { $ne: owner._id },
    isActive: true,
    role: "customer"
  }).lean();

  if (anotherCustomer) {
    const otherSession =
      await createSession(anotherCustomer);

    const otherCookie =
      `${cookieName}=${otherSession.accessToken}`;

    await request(app)
      .get(`${prefix}/${testOrderId}`)
      .set("Origin", origin)
      .set("Cookie", otherCookie)
      .expect(404);

    pass("Another customer cannot access owner order");

    const otherList = await request(app)
      .get(prefix)
      .set("Origin", origin)
      .set("Cookie", otherCookie)
      .expect(200);

    const otherExpectedCount =
      await Order.countDocuments({
        customerId: anotherCustomer._id
      });

    assert.equal(
      otherList.body.data.pagination.total,
      otherExpectedCount
    );

    for (const item of otherList.body.data.items) {
      const owned = await Order.exists({
        _id: item.id,
        customerId: anotherCustomer._id
      });

      assert.ok(owned);
    }

    assert.equal(
      otherList.body.data.items.some(
        item => item.id === testOrderId
      ),
      false
    );

    pass("Cross-customer order listing protected");

  } else {
    skip("No second active customer available");
  }

  console.log("\n===== ORIGIN SECURITY =====");

  await request(app)
    .get(prefix)
    .set("Origin", "https://unauthorized.example")
    .set("Cookie", ownerCookie)
    .expect(403);

  pass("Unauthorized origin blocked");

  console.log("\n===== REVOKED SESSION SECURITY =====");

  await revokeCustomerSession(
    String(owner._id),
    ownerSession.sessionId
  );

  await authenticatedGet(prefix)
    .expect(401);

  pass("Revoked session cannot access orders");

  console.log("\n===== ORDER PRESERVATION =====");

  const finalOrder = await Order.findById(
    testOrderId
  ).lean();

  assert.deepEqual(finalOrder, testOrder);

  pass("Existing test order unchanged");

  console.log("\n===== HTTP TEST RESULTS =====");

  console.table({
    passed,
    skipped,
    failed: 0
  });

  if (skipped > 0) {
    console.log(
      "NOTE: Skipped scenarios require separate validation"
    );
  }
}

async function cleanup() {
  let failures = 0;

  console.log("\n===== TEMPORARY SESSION CLEANUP =====");

  for (const session of temporarySessions) {
    try {
      await revokeCustomerSession(
        session.customerId,
        session.sessionId
      );

      console.log("Temporary test session revoked");
    } catch (error) {
      failures++;
      console.error(
        "Session cleanup failed:",
        error.name
      );
    }
  }

  await mongoose.disconnect();

  if (failures > 0) {
    process.exitCode = 1;
  }
}

(async () => {
  try {
    await run();
  } catch (error) {
    console.error(
      "HTTP VALIDATION FAILED:",
      error.message
    );

    process.exitCode = 1;
  } finally {
    await cleanup();
  }

  if (!process.exitCode) {
    console.log("\n========================================");
    console.log("LIVE CUSTOMER ORDER HTTP TESTS PASSED");
    console.log(`PASSED: ${passed}`);
    console.log(`SKIPPED: ${skipped}`);
    console.log("TEMPORARY TEST SESSIONS REVOKED");
    console.log("EXISTING ORDER PRESERVED");
    console.log("NO PAYMENT ACTIVATION");
    console.log("========================================");
  }
})();
