const test = require("node:test");
const assert = require("node:assert/strict");

const {
  canTransition,
  nextStatus
} = require("../../src/services/orderLifecycle");

const {
  listSchema,
  transitionSchema
} = require("../../src/validators/orderValidation");

const Order = require("../../src/models/Order");

const sequence = [
  "confirmed",
  "processing",
  "packed",
  "shipped",
  "delivered"
];

for (let i = 0; i < sequence.length - 1; i++) {
  test(`Allow ${sequence[i]} to ${sequence[i + 1]}`, () => {
    assert.equal(
      canTransition(sequence[i], sequence[i + 1]),
      true
    );
  });
}

for (const from of [...sequence, "cancelled"]) {
  for (const to of [...sequence, "cancelled"]) {
    if (nextStatus(from) === to) continue;

    test(`Reject ${from} to ${to}`, () => {
      assert.equal(canTransition(from, to), false);
    });
  }
}

test("Terminal order cannot advance", () => {
  assert.equal(nextStatus("delivered"), null);
  assert.equal(nextStatus("cancelled"), null);
});

test("Default pagination", () => {
  const data = listSchema.parse({});
  assert.equal(data.page, 1);
  assert.equal(data.limit, 20);
});

test("Valid order filters", () => {
  assert.ok(listSchema.safeParse({
    page: "2",
    limit: "50",
    status: "confirmed",
    customerType: "guest",
    search: "BC-123"
  }).success);
});

for (const input of [
  { page: "0" },
  { page: "-1" },
  { page: "1.5" },
  { limit: "101" },
  { status: "unknown" },
  { customerType: "unknown" },
  { search: { $ne: "" } },
  { sort: "arbitrary" }
]) {
  test(`Reject invalid filter ${JSON.stringify(input)}`, () => {
    assert.equal(listSchema.safeParse(input).success, false);
  });
}

test("Processing with valid version", () => {
  assert.ok(transitionSchema.safeParse({
    status: "processing",
    version: 0
  }).success);
});

test("Shipment details required", () => {
  assert.equal(transitionSchema.safeParse({
    status: "shipped",
    version: 2
  }).success, false);
});

const shipment = {
  courier: "Test Courier",
  awbNumber: "AWB123",
  trackingUrl: "https://example.com/tracking/AWB123"
};

test("Valid shipment accepted", () => {
  assert.ok(transitionSchema.safeParse({
    status: "shipped",
    version: 2,
    shipment
  }).success);
});

for (const input of [
  { status: "cancelled", version: 0 },
  { status: "processing" },
  { status: "processing", version: -1 },
  { status: "processing", version: 1.5 },
  { status: "processing", version: 0, paymentStatus: "paid" },
  { status: "processing", version: 0, totalPayable: 1 },
  { status: "processing", version: 0, shipment },
  {
    status: "shipped",
    version: 2,
    shipment: { ...shipment, trackingUrl: "javascript:alert(1)" }
  },
  {
    status: "shipped",
    version: 2,
    shipment: { ...shipment, trackingUrl: "http://example.com" }
  },
  {
    status: "shipped",
    version: 2,
    shipment: { ...shipment, trackingUrl: "https://user:pass@example.com" }
  }
]) {
  test(`Reject invalid transition ${JSON.stringify(input)}`, () => {
    assert.equal(
      transitionSchema.safeParse(input).success,
      false
    );
  });
}

test("Order concurrency protection preserved", () => {
  assert.equal(
    Order.schema.options.optimisticConcurrency,
    true
  );
});

test("Order history available", () => {
  assert.ok(Order.schema.path("fulfillmentHistory"));
});

test("Shipment fields available", () => {
  assert.ok(Order.schema.path("shipment.awbNumber"));
  assert.ok(Order.schema.path("shipment.shippedAt"));
  assert.ok(Order.schema.path("shipment.deliveredAt"));
});

test("Explicit pagination returns numbers", () => {
  const data = listSchema.parse({
    page: "2",
    limit: "50"
  });

  assert.equal(data.page, 2);
  assert.equal(data.limit, 50);
});

test("Partial pagination preserves numeric defaults", () => {
  const first = listSchema.parse({ page: "3" });
  assert.equal(first.page, 3);
  assert.equal(first.limit, 20);

  const second = listSchema.parse({ limit: "10" });
  assert.equal(second.page, 1);
  assert.equal(second.limit, 10);
});
