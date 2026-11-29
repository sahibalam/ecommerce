const test = require("node:test");
const assert = require("node:assert/strict");

const {
  calculateLine
} = require("../../src/services/cartPricingService");

const item = {
  productId: "aaaaaaaaaaaaaaaaaaaaaaaa",
  variantId: null,
  quantity: 2
};

const product = {
  name: "Test Serum",
  slug: "test-serum",
  status: "published",
  productType: "simple",
  sellingPrice: 49900,
  mrp: 59900,
  stockQuantity: 10,
  reservedQuantity: 2,
  trackInventory: true
};

test("Calculate latest server-side price", () => {
  const line = calculateLine(item, product, null, true);

  assert.equal(line.available, true);
  assert.equal(line.lineTotal, 99800);
});

test("Reserved inventory reduces available quantity", () => {
  const line = calculateLine(
    { ...item, quantity: 9 },
    product,
    null,
    true
  );

  assert.equal(line.available, false);
  assert.equal(line.lineTotal, 0);
});

test("Reject unpublished products", () => {
  assert.equal(calculateLine(
    item,
    { ...product, status: "draft" },
    null,
    true
  ).available, false);
});

test("Reject inactive category", () => {
  assert.equal(calculateLine(
    item, product, null, false
  ).available, false);
});

test("Reject missing products", () => {
  assert.equal(calculateLine(
    item, null, null, true
  ).available, false);
});

test("Reject invalid price", () => {
  assert.equal(calculateLine(
    item,
    { ...product, sellingPrice: 0 },
    null,
    true
  ).available, false);
});

test("Reject missing variant for variable product", () => {
  assert.equal(calculateLine(
    item,
    { ...product, productType: "variable" },
    null,
    true
  ).available, false);
});

test("Use selected variant price", () => {
  const variant = {
    productId: item.productId,
    isActive: true,
    sellingPrice: 29900,
    mrp: 39900,
    stockQuantity: 10,
    reservedQuantity: 0
  };

  const line = calculateLine(
    { ...item, variantId: "bbbbbbbbbbbbbbbbbbbbbbbb" },
    { ...product, productType: "variable" },
    variant,
    true
  );

  assert.equal(line.available, true);
  assert.equal(line.lineTotal, 59800);
});

test("Reject inactive variant", () => {
  assert.equal(calculateLine(
    { ...item, variantId: "bbbbbbbbbbbbbbbbbbbbbbbb" },
    { ...product, productType: "variable" },
    {
      productId: item.productId,
      isActive: false
    },
    true
  ).available, false);
});
