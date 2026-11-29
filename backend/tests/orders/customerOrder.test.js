const test = require("node:test");
const assert = require("node:assert/strict");

const service = require(
  "../../src/services/customerOrderService"
);

const {
  listSchema
} = require(
  "../../src/validators/customerOrderValidation"
);

const Order = require("../../src/models/Order");

const Product = require("../../src/models/Product");
const Variant = require("../../src/models/ProductVariant");

function mockOrderImageCatalog(t) {
  for (const Model of [Product, Variant]) {
    t.mock.method(Model, "find", () => ({
      select() { return this; },
      maxTimeMS() { return this; },
      async lean() { return []; }
    }));
  }
}


const customerId = "507f1f77bcf86cd799439011";
const orderId = "507f1f77bcf86cd799439012";
const otherCustomerId = "507f1f77bcf86cd799439013";

function fixture() {
  return {
    _id: orderId,
    customerId,
    orderNumber: "BC-TEST",
    status: "shipped",
    paymentStatus: "paid",
    subtotal: 149700,
    shippingCharge: 0,
    totalPayable: 149700,
    currency: "INR",
    createdAt: new Date(),
    confirmedAt: new Date(),
    paymentAttemptId: "PRIVATE_PAYMENT_ATTEMPT",
    checkoutReservationId: "PRIVATE_RESERVATION",
    razorpayOrderId: "PRIVATE_RAZORPAY_ORDER",
    razorpayPaymentId: "PRIVATE_RAZORPAY_PAYMENT",
    items: [{
      productId: "507f1f77bcf86cd799439014",
      variantId: "507f1f77bcf86cd799439015",
      name: "Beauty Product",
      brandName: "Test Brand",
      sku: "TEST-SKU",
      quantity: 3,
      unitPrice: 49900,
      lineTotal: 149700,
      options: [{
        name: "Size",
        value: "100 ml",
        internalField: "PRIVATE_OPTION"
      }]
    }],
    deliveryAddress: {
      recipientName: "Test Customer",
      city: "Kolkata",
      country: "India",
      internalField: "PRIVATE_ADDRESS"
    },
    shipment: {
      courier: "Test Courier",
      awbNumber: "TESTAWB123",
      trackingUrl: "https://example.com/track/TESTAWB123",
      shippedAt: new Date()
    },
    fulfillmentHistory: [{
      from: "packed",
      to: "shipped",
      adminId: "PRIVATE_ADMIN_ID",
      note: "PRIVATE_ADMIN_NOTE",
      changedAt: new Date()
    }]
  };
}

test("Default pagination", () => {
  assert.deepEqual(
    listSchema.parse({}),
    { page: 1, limit: 10 }
  );
});

test("Explicit pagination", () => {
  assert.deepEqual(
    listSchema.parse({ page: "2", limit: "20" }),
    { page: 2, limit: 20 }
  );
});

for (const input of [
  { page: "0" },
  { page: "-1" },
  { limit: "51" },
  { customerId: otherCustomerId },
  { page: { $ne: "" } },
  { sort: "arbitrary" }
]) {
  test(`Reject invalid query ${JSON.stringify(input)}`, () => {
    assert.equal(
      listSchema.safeParse(input).success,
      false
    );
  });
}

test("Customer summary preserves historical prices", () => {
  const result = service.presentSummary(fixture());

  assert.equal(result.totalPayable, 149700);
  assert.equal(result.shippingCharge, 0);
  assert.equal(result.itemCount, 3);
  assert.equal(result.status, "shipped");
  assert.equal(result.paymentStatus, "paid");
});

test("Product variant options are customer-safe", () => {
  const result = service.presentDetails(fixture());

  assert.deepEqual(result.items[0].options, [{
    name: "Size",
    value: "100 ml"
  }]);
});

test("Customer detail excludes internal information", () => {
  const result = service.presentDetails(fixture());
  const serialized = JSON.stringify(result);

  assert.equal(serialized.includes("PRIVATE_"), false);

  for (const key of [
    "customerId",
    "paymentAttemptId",
    "checkoutReservationId",
    "razorpayOrderId",
    "razorpayPaymentId"
  ]) {
    assert.equal(Object.hasOwn(result, key), false);
  }
});

test("Summary excludes address and fulfillment history", () => {
  const result = service.presentSummary(fixture());

  assert.equal(Object.hasOwn(result, "deliveryAddress"), false);
  assert.equal(Object.hasOwn(result, "timeline"), false);
  assert.equal(Object.hasOwn(result, "shipment"), false);
});

test("Customer timeline excludes internal admin notes", () => {
  const result = service.presentDetails(fixture());

  assert.equal(result.timeline.length, 2);
  assert.equal(result.timeline[0].to, "confirmed");
  assert.equal(result.timeline[1].to, "shipped");
  assert.equal(
    Object.hasOwn(result.timeline[1], "adminId"),
    false
  );
  assert.equal(
    Object.hasOwn(result.timeline[1], "note"),
    false
  );
});

test("Valid HTTPS tracking URL accepted", () => {
  assert.equal(
    service.safeTrackingUrl("https://example.com/track"),
    "https://example.com/track"
  );
});

for (const url of [
  null,
  "",
  "javascript:alert(1)",
  "http://example.com",
  "https://user:pass@example.com",
  "data:text/html,test"
]) {
  test(`Reject unsafe tracking URL ${url}`, () => {
    assert.equal(service.safeTrackingUrl(url), null);
  });
}

test("Missing customer identity rejected", async () => {
  await assert.rejects(
    service.listOrders(null, {}),
    error => error.statusCode === 401
  );

  await assert.rejects(
    service.getOrder(null, orderId),
    error => error.statusCode === 401
  );
});

test("Invalid order ID rejected", async () => {
  await assert.rejects(
    service.getOrder(customerId, "invalid"),
    error => error.statusCode === 400
  );
});

test("Order detail query enforces customer ownership", async t => {
  mockOrderImageCatalog(t);

  const mock = t.mock.method(Order, "findOne", filter => {
    assert.deepEqual(filter, {
      _id: orderId,
      customerId
    });

    return {
      select() { return this; },
      maxTimeMS() { return this; },
      async lean() { return fixture(); }
    };
  });

  const result = await service.getOrder(customerId, orderId);

  assert.equal(result.id, orderId);
  assert.equal(mock.mock.callCount(), 1);
});

test("Another customer's order returns 404", async t => {
  t.mock.method(Order, "findOne", filter => {
    assert.deepEqual(filter, {
      _id: orderId,
      customerId: otherCustomerId
    });

    return {
      select() { return this; },
      maxTimeMS() { return this; },
      async lean() { return null; }
    };
  });

  await assert.rejects(
    service.getOrder(otherCustomerId, orderId),
    error =>
      error.statusCode === 404 &&
      error.code === "ORDER_NOT_FOUND"
  );
});

test("Order list and count use customer ownership", async t => {
  mockOrderImageCatalog(t);

  t.mock.method(Order, "find", filter => {
    assert.deepEqual(filter, { customerId });

    return {
      select() { return this; },
      sort(value) {
        assert.deepEqual(value, {
          createdAt: -1,
          _id: -1
        });
        return this;
      },
      skip(value) {
        assert.equal(value, 0);
        return this;
      },
      limit(value) {
        assert.equal(value, 10);
        return this;
      },
      maxTimeMS() { return this; },
      async lean() { return [fixture()]; }
    };
  });

  t.mock.method(Order, "countDocuments", filter => {
    assert.deepEqual(filter, { customerId });

    return {
      async maxTimeMS() { return 1; }
    };
  });

  const result = await service.listOrders(customerId, {});

  assert.equal(result.items.length, 1);
  assert.equal(result.pagination.total, 1);
  assert.equal(result.pagination.totalPages, 1);
});
