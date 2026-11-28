const test = require("node:test");
const assert = require("node:assert/strict");

const {
  summarizeItem,
  buildInventorySummary
} = require("../../src/services/inventorySummaryService");

const product = {
  _id: "product-1",
  __v: 3,
  status: "draft",
  productType: "simple",
  sku: "SERUM-01",
  stockQuantity: 20,
  reservedQuantity: 4,
  lowStockThreshold: 5,
  trackInventory: true
};

const variant = {
  _id: "variant-1",
  sku: "SERUM-30ML",
  options: [{ name: "Size", value: "30ml" }],
  stockQuantity: 10,
  reservedQuantity: 3,
  lowStockThreshold: 5,
  isActive: true
};

test("Simple product inventory summary", () => {
  const result = buildInventorySummary(product);

  assert.equal(result.stockQuantity, 20);
  assert.equal(result.reservedQuantity, 4);
  assert.equal(result.availableQuantity, 16);
  assert.equal(result.productVersion, 3);
  assert.equal(result.isLowStock, false);
  assert.equal(result.isOutOfStock, false);
});

test("Legacy product defaults", () => {
  const result = buildInventorySummary({
    ...product,
    productType: undefined,
    reservedQuantity: undefined
  });

  assert.equal(result.productType, "simple");
  assert.equal(result.reservedQuantity, 0);
  assert.equal(result.availableQuantity, 20);
});

test("Low stock uses available stock", () => {
  const result = summarizeItem({
    ...product,
    reservedQuantity: 15
  });

  assert.equal(result.availableQuantity, 5);
  assert.equal(result.isLowStock, true);
});

test("Fully reserved inventory is out of stock", () => {
  const result = summarizeItem({
    ...product,
    reservedQuantity: 20
  });

  assert.equal(result.availableQuantity, 0);
  assert.equal(result.isOutOfStock, true);
});

test("Untracked product does not show stock alerts", () => {
  const result = summarizeItem({
    ...product,
    stockQuantity: 0,
    reservedQuantity: 0
  }, false);

  assert.equal(result.isLowStock, false);
  assert.equal(result.isOutOfStock, false);
});

test("Variable inventory aggregates all variants", () => {
  const result = buildInventorySummary({
    ...product,
    productType: "variable"
  }, [
    variant,
    {
      ...variant,
      _id: "variant-2",
      sku: "SERUM-50ML",
      stockQuantity: 20,
      reservedQuantity: 5,
      isActive: false
    }
  ]);

  assert.equal(result.stockQuantity, 30);
  assert.equal(result.reservedQuantity, 8);
  assert.equal(result.availableQuantity, 22);
  assert.equal(result.activeAvailableQuantity, 7);
  assert.equal(result.variantCount, 2);
  assert.equal(result.activeVariantCount, 1);
});

test("Inactive variants excluded from stock alerts", () => {
  const result = buildInventorySummary({
    ...product,
    productType: "variable"
  }, [
    variant,
    {
      ...variant,
      _id: "variant-2",
      stockQuantity: 0,
      reservedQuantity: 0,
      isActive: false
    }
  ]);

  assert.equal(result.lowStockVariantCount, 0);
  assert.equal(result.outOfStockVariantCount, 0);
});

test("Empty variable product is unavailable", () => {
  const result = buildInventorySummary({
    ...product,
    productType: "variable"
  }, []);

  assert.equal(result.stockQuantity, 0);
  assert.equal(result.activeVariantCount, 0);
  assert.equal(result.isOutOfStock, true);
});

test("All active variants out of stock", () => {
  const result = buildInventorySummary({
    ...product,
    productType: "variable"
  }, [{
    ...variant,
    reservedQuantity: 10
  }]);

  assert.equal(result.isOutOfStock, true);
  assert.equal(result.outOfStockVariantCount, 1);
});

test("Reject inconsistent inventory", () => {
  assert.throws(() => summarizeItem({
    ...product,
    reservedQuantity: 21
  }));
});
