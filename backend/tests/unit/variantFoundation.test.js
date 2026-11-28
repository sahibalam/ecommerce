const test = require("node:test");
const assert = require("node:assert/strict");
const mongoose = require("mongoose");

const Variant = require("../../src/models/ProductVariant");

const Movement = require(
  "../../src/models/InventoryMovement"
);

const Reservation = require(
  "../../src/models/InventoryReservation"
);

const {
  variantCreate,
  variantUpdate,
  stockAdjustment
} = require("../../src/validators/variantValidation");

const productId = new mongoose.Types.ObjectId();

function variant(overrides = {}) {
  return new Variant({
    productId,
    options: [{ name: "Size", value: "30 ml" }],
    sku: "SERUM-30",
    mrp: 69900,
    sellingPrice: 59900,
    ...overrides
  });
}

test("Valid variant model", async () => {
  await variant().validate();
});

test("SKU normalized to uppercase", async () => {
  const item = variant({ sku: "serum-30" });
  await item.validate();
  assert.equal(item.sku, "SERUM-30");
});

test("Price above MRP rejected", async () => {
  await assert.rejects(
    variant({ sellingPrice: 70000 }).validate()
  );
});

test("Fractional price rejected", async () => {
  await assert.rejects(
    variant({ sellingPrice: 59900.5 }).validate()
  );
});

test("Negative stock rejected", async () => {
  await assert.rejects(
    variant({ stockQuantity: -1 }).validate()
  );
});

test("Excess reserved stock rejected", async () => {
  await assert.rejects(
    variant({
      stockQuantity: 5,
      reservedQuantity: 6
    }).validate()
  );
});

test("Duplicate option names rejected", async () => {
  await assert.rejects(
    variant({
      options: [
        { name: "Size", value: "30 ml" },
        { name: "size", value: "50 ml" }
      ]
    }).validate()
  );
});

test("Combination key ignores case and option order", async () => {
  const a = variant({
    options: [
      { name: "Size", value: "30 ml" },
      { name: "Shade", value: "Pink" }
    ]
  });

  const b = variant({
    options: [
      { name: "shade", value: "pink" },
      { name: "size", value: "30 ML" }
    ]
  });

  await a.validate();
  await b.validate();

  assert.equal(a.combinationKey, b.combinationKey);
});

test("Variant creation accepts opening stock", () => {
  assert.ok(variantCreate.safeParse({
    options: [{ name: "Size", value: "30 ml" }],
    sku: "SERUM-30",
    mrp: 69900,
    sellingPrice: 59900,
    openingStock: 100
  }).success);
});

for (const field of [
  "stockQuantity",
  "reservedQuantity",
  "productId",
  "combinationKey",
  "openingStock",
  "__v"
]) {
  test("Variant update rejects " + field, () => {
    assert.equal(
      variantUpdate.safeParse({
        [field]: 1
      }).success,
      false
    );
  });
}

function movement(overrides = {}) {
  return new Movement({
    productId,
    sku: "SERUM-30",
    type: "restock",
    stockBefore: 10,
    stockAfter: 15,
    reservedBefore: 0,
    reservedAfter: 0,
    reason: "New stock",
    operationId: "test-operation",
    ...overrides
  });
}

test("Valid restock movement", async () => {
  await movement().validate();
});

test("Invalid restock rejected", async () => {
  await assert.rejects(
    movement({ stockAfter: 5 }).validate()
  );
});

test("Valid reservation movement", async () => {
  await movement({
    type: "reserve",
    stockAfter: 10,
    reservedAfter: 3
  }).validate();
});

test("Valid reserved stock sale", async () => {
  await movement({
    type: "sale",
    stockBefore: 10,
    stockAfter: 7,
    reservedBefore: 3,
    reservedAfter: 0
  }).validate();
});

test("Invalid sale movement rejected", async () => {
  await assert.rejects(
    movement({
      type: "sale",
      stockAfter: 7
    }).validate()
  );
});

test("Reservation cannot exceed stock", async () => {
  await assert.rejects(
    movement({
      type: "reserve",
      stockAfter: 10,
      reservedAfter: 11
    }).validate()
  );
});

test("Active reservation valid", async () => {
  await new Reservation({
    productId,
    reservationKey: "test-reservation",
    quantity: 2,
    expiresAt: new Date(Date.now() + 900000)
  }).validate();
});

test("Finalized reservation requires timestamp", async () => {
  await assert.rejects(
    new Reservation({
      productId,
      reservationKey: "test-reservation",
      quantity: 2,
      status: "released",
      expiresAt: new Date()
    }).validate()
  );
});

test("Reservations have no unsafe TTL index", () => {
  assert.ok(
    Reservation.schema.indexes().every(
      ([, options]) =>
        options.expireAfterSeconds === undefined
    )
  );
});

const adjustment = {
  type: "restock",
  quantity: 10,
  reason: "New stock received",
  operationId: "123e4567-e89b-42d3-a456-426614174000"
};

test("Valid stock adjustment", () => {
  assert.ok(stockAdjustment.safeParse(adjustment).success);
});

for (const quantity of [0, -1, 1.5, 100000001]) {
  test("Invalid restock quantity: " + quantity, () => {
    assert.equal(
      stockAdjustment.safeParse({
        ...adjustment,
        quantity
      }).success,
      false
    );
  });
}

test("Damage requires negative adjustment", () => {
  assert.ok(stockAdjustment.safeParse({
    ...adjustment,
    type: "damage",
    quantity: -2
  }).success);
});

test("Direct reservation adjustment rejected", () => {
  assert.equal(
    stockAdjustment.safeParse({
      ...adjustment,
      type: "reserve"
    }).success,
    false
  );
});
