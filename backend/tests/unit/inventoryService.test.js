const test = require("node:test");
const assert = require("node:assert/strict");
const mongoose = require("mongoose");

const Product = require("../../src/models/Product");

const {
  adjust,
  recordMovement,
  assertSameOperation
} = require("../../src/services/inventoryService");

const productId = new mongoose.Types.ObjectId();
const adminId = new mongoose.Types.ObjectId();

function product(overrides = {}) {
  return new Product({
    name: "Inventory test product",
    slug: "inventory-test-product",
    sku: "INVENTORY-TEST",
    categoryId: new mongoose.Types.ObjectId(),
    mrp: 50000,
    sellingPrice: 40000,
    stockQuantity: 10,
    ...overrides
  });
}

test("Legacy product defaults to simple", async () => {
  const item = product();

  await item.validate();

  assert.equal(item.productType, "simple");
  assert.equal(item.reservedQuantity, 0);
});

test("Valid simple product reservations", async () => {
  await product({
    reservedQuantity: 5
  }).validate();
});

test("Reserved stock cannot exceed physical stock", async () => {
  await assert.rejects(
    product({ reservedQuantity: 11 }).validate()
  );
});

test("Cannot disable tracking with reservations", async () => {
  await assert.rejects(
    product({
      reservedQuantity: 5,
      trackInventory: false
    }).validate()
  );
});

test("Valid variable product", async () => {
  await product({
    productType: "variable",
    stockQuantity: 0
  }).validate();
});

for (const overrides of [
  { stockQuantity: 10 },
  { reservedQuantity: 1 },
  { trackInventory: false },
  { allowBackorders: true }
]) {
  test(
    "Reject invalid variable inventory: " +
      JSON.stringify(overrides),
    async () => {
      await assert.rejects(
        product({
          productType: "variable",
          stockQuantity: 0,
          ...overrides
        }).validate()
      );
    }
  );
}

const input = {
  type: "restock",
  quantity: 5,
  reason: "Stock received",
  operationId: "123e4567-e89b-42d3-a456-426614174000"
};

const previous = {
  productId,
  adminId,
  variantId: null,
  type: "restock",
  reason: "Stock received",
  stockBefore: 10,
  stockAfter: 15
};

test("Identical operation replay accepted", () => {
  assert.doesNotThrow(() =>
    assertSameOperation(
      previous, productId, input, adminId
    )
  );
});

for (const changes of [
  { quantity: 6 },
  { type: "return" },
  { reason: "Different reason" },
  { variantId: new mongoose.Types.ObjectId() }
]) {
  test(
    "Reject operation ID reuse: " +
      JSON.stringify(changes),
    () => {
      assert.throws(
        () => assertSameOperation(
          previous,
          productId,
          { ...input, ...changes },
          adminId
        ),
        { code: "INVENTORY_OPERATION_CONFLICT" }
      );
    }
  );
}

test("Reject operation replay by another admin", () => {
  assert.throws(
    () => assertSameOperation(
      previous,
      productId,
      input,
      new mongoose.Types.ObjectId()
    ),
    { code: "INVENTORY_OPERATION_CONFLICT" }
  );
});

test("Reject operation replay for another product", () => {
  assert.throws(
    () => assertSameOperation(
      previous,
      new mongoose.Types.ObjectId(),
      input,
      adminId
    ),
    { code: "INVENTORY_OPERATION_CONFLICT" }
  );
});

test("Reject movement without transaction", async () => {
  await assert.rejects(
    recordMovement({ session: null }),
    /active transaction/
  );
});

test("Reject invalid adjustment before database access", async () => {
  await assert.rejects(
    adjust(productId, {
      ...input,
      quantity: 0
    }, 0, adminId),
    { code: "INVALID_STOCK_ADJUSTMENT" }
  );
});

test("Reject missing product version", async () => {
  await assert.rejects(
    adjust(productId, input, undefined, adminId),
    { code: "PRODUCT_VERSION_REQUIRED" }
  );
});

test("Reject invalid product version", async () => {
  await assert.rejects(
    adjust(productId, input, -1, adminId),
    { code: "INVALID_PRODUCT_VERSION" }
  );
});

test("Reject invalid admin reference", async () => {
  await assert.rejects(
    adjust(productId, input, 0, null),
    { code: "INVALID_INVENTORY_REFERENCE" }
  );
});
