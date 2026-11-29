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
  assert.equal(testOrder.status, "delivered");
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
  assert.equal(detail.status, testOrder.status);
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
    "imageSnapshot",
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


  console.log("\n===== LIVE ORDER IMAGE VALIDATION =====");

  const existingOrders = await Order.find({
    customerId: owner._id
  }).sort({ createdAt: -1 }).lean();

  assert.ok(
    existingOrders.length >= 2,
    "Expected at least two existing customer orders"
  );

  const confirmedOrder = existingOrders.find(order =>
    order.status === "confirmed" &&
    order.paymentStatus === "paid" &&
    order.totalPayable === 57800
  );

  assert.ok(
    confirmedOrder,
    "Expected confirmed test order not found"
  );

  assert.equal(testOrder.totalPayable, 149700);

  const targetOrders = [
    confirmedOrder,
    testOrder
  ];

  const verifiedUrls = new Set();

  async function verifyImage(item) {
    assert.ok(item.image, "Product image missing");

    assert.deepEqual(
      Object.keys(item.image).sort(),
      ["altText", "url"]
    );

    assert.equal(typeof item.image.url, "string");
    assert.equal(typeof item.image.altText, "string");

    const url = new URL(item.image.url);

    assert.equal(url.protocol, "https:");
    assert.equal(url.username, "");
    assert.equal(url.password, "");

    assert.ok(
      url.searchParams.has("X-Amz-Signature"),
      "Expected AWS signed image URL"
    );

    assert.ok(
      url.searchParams.has("X-Amz-Expires"),
      "Signed URL expiry missing"
    );

    if (verifiedUrls.has(item.image.url)) {
      return;
    }

    let imageResponse;

    try {
      imageResponse = await fetch(item.image.url, {
        method: "GET",
        redirect: "error",
        signal: AbortSignal.timeout(20000)
      });
    } catch {
      throw new Error("S3 image request failed");
    }

    assert.equal(
      imageResponse.status,
      200,
      "S3 image did not return HTTP 200"
    );

    const contentType =
      imageResponse.headers.get("content-type") || "";

    assert.match(
      contentType,
      /^image\/(webp|jpeg|png)(;|$)/i
    );

    const bytes = Buffer.from(
      await imageResponse.arrayBuffer()
    );

    assert.ok(
      bytes.length > 0,
      "Empty image response"
    );

    const isWebP =
      bytes.subarray(0, 4).toString() === "RIFF" &&
      bytes.subarray(8, 12).toString() === "WEBP";

    const isJPEG =
      bytes[0] === 0xff &&
      bytes[1] === 0xd8 &&
      bytes[2] === 0xff;

    const isPNG =
      bytes.subarray(0, 8).toString("hex") ===
      "89504e470d0a1a0a";

    assert.ok(
      isWebP || isJPEG || isPNG,
      "Invalid image file signature"
    );

    verifiedUrls.add(item.image.url);

    console.log("S3 HTTP status: 200");
    console.log("Image content type:", contentType);
    console.log("Image size:", bytes.length, "bytes");
  }

  for (const original of targetOrders) {
    const id = String(original._id);

    console.log("\nOrder:", original.orderNumber);
    console.log("Status:", original.status);
    console.log("Amount INR:", original.totalPayable / 100);

    const listOrder = list.body.data.items.find(
      order => order.id === id
    );

    assert.ok(
      listOrder,
      "Expected order missing from order list"
    );

    assert.equal(listOrder.status, original.status);
    assert.equal(listOrder.totalPayable, original.totalPayable);

    const detailResponse = await authenticatedGet(
      prefix + "/" + id
    ).expect(200);

    verifyPrivacy(detailResponse.body);

    const orderDetail = detailResponse.body.data.order;

    assert.equal(orderDetail.status, original.status);
    assert.equal(orderDetail.paymentStatus, original.paymentStatus);
    assert.equal(orderDetail.subtotal, original.subtotal);
    assert.equal(orderDetail.shippingCharge, original.shippingCharge);
    assert.equal(orderDetail.totalPayable, original.totalPayable);

    assert.equal(
      orderDetail.items.length,
      original.items.length
    );

    assert.equal(
      listOrder.items.length,
      original.items.length
    );

    for (let i = 0; i < original.items.length; i++) {
      const savedItem = original.items[i];
      const listItem = listOrder.items[i];
      const detailItem = orderDetail.items[i];

      for (const item of [listItem, detailItem]) {
        assert.equal(
          item.productId,
          String(savedItem.productId)
        );

        assert.equal(item.quantity, savedItem.quantity);
        assert.equal(item.unitPrice, savedItem.unitPrice);
        assert.equal(item.lineTotal, savedItem.lineTotal);

        await verifyImage(item);
      }

      console.log("Product:", detailItem.name);
      console.log("Quantity:", detailItem.quantity);

      pass("Order list and detail product image verified");
    }

    const unchanged = await Order.findById(id).lean();

    assert.deepEqual(unchanged, original);

    pass("Existing order preserved: " + original.status);
  }

  assert.ok(verifiedUrls.size > 0);

  pass("Actual AWS S3 image retrieval verified");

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
    console.log("LIVE CUSTOMER ORDER IMAGE TESTS PASSED");
    console.log(`PASSED: ${passed}`);
    console.log(`SKIPPED: ${skipped}`);
    console.log("TEMPORARY TEST SESSIONS REVOKED");
    console.log("EXISTING ORDER PRESERVED");
    console.log("NO PAYMENT ACTIVATION");
    console.log("========================================");
  }
})();
