import test from "node:test";
import assert from "node:assert/strict";

import {
  createVariantForm,
  buildVariantPayload,
  normalizeVariantOptions
} from "../src/utils/variantForm.js";

import {
  createInventoryForm,
  buildAdjustmentPayload,
  previewAdjustment
} from "../src/utils/inventoryForm.js";

function variant(overrides = {}) {
  return {
    ...createVariantForm(),
    options: [{ name: "Size", value: "30ml" }],
    sku: "serum-30",
    mrp: "599",
    sellingPrice: "499.50",
    openingStock: "20",
    ...overrides
  };
}

test("Variant creation converts rupees to paise", () => {
  const result = buildVariantPayload(variant());

  assert.equal(result.sku, "SERUM-30");
  assert.equal(result.mrp, 59900);
  assert.equal(result.sellingPrice, 49950);
  assert.equal(result.openingStock, 20);
  assert.equal(result.costPrice, null);
});

test("Variant editing excludes opening stock", () => {
  const result = buildVariantPayload(
    variant(),
    { editing: true }
  );

  assert.ok(!Object.hasOwn(result, "openingStock"));
});

test("Existing variant price hydration", () => {
  const form = createVariantForm({
    mrp: 59900,
    sellingPrice: 49950
  });

  assert.equal(form.mrp, "599.00");
  assert.equal(form.sellingPrice, "499.50");
});

for (const invalid of [
  { sku: "!" },
  { mrp: "10", sellingPrice: "20" },
  { sellingPrice: "1.999" },
  { openingStock: "-1" },
  { openingStock: "1.5" },
  { openingStock: "100000001" },
  { lowStockThreshold: "" },
  { displayOrder: "100001" },
  { imageId: "invalid" },
  { isActive: "true" },
  { options: [] },
  { options: [{ name: "", value: "30ml" }] }
]) {
  test(`Reject invalid variant: ${JSON.stringify(invalid)}`, () => {
    assert.throws(() =>
      buildVariantPayload(variant(invalid))
    );
  });
}

test("Duplicate normalized option names rejected", () => {
  assert.throws(() =>
    normalizeVariantOptions([
      { name: "Size", value: "30ml" },
      { name: " size ", value: "50ml" }
    ])
  );
});

test("Maximum three option types", () => {
  assert.throws(() =>
    normalizeVariantOptions(
      ["Size", "Shade", "Pack", "Style"].map(name => ({
        name,
        value: "Example"
      }))
    )
  );
});

function adjustment(overrides = {}) {
  return {
    ...createInventoryForm(),
    quantity: "5",
    reason: "New stock received",
    ...overrides
  };
}

test("Restock payload", () => {
  const form = adjustment();
  const result = buildAdjustmentPayload(form);

  assert.equal(result.quantity, 5);
  assert.equal(result.operationId, form.operationId);
});

test("Negative damage adjustment", () => {
  const result = buildAdjustmentPayload(
    adjustment({ type: "damage", quantity: "-2" })
  );

  assert.equal(result.quantity, -2);
});

test("Signed stock correction", () => {
  assert.equal(buildAdjustmentPayload(
    adjustment({ type: "adjustment", quantity: "-3" })
  ).quantity, -3);
});

for (const invalid of [
  { quantity: "0" },
  { quantity: "1.5" },
  { quantity: "-1" },
  { quantity: "100000001" },
  { type: "damage", quantity: "2" },
  { type: "expiry", quantity: "2" },
  { type: "return", quantity: "-2" },
  { type: "sale" },
  { reason: "a" },
  { operationId: "invalid" },
  { variantId: "invalid" }
]) {
  test(`Reject invalid adjustment: ${JSON.stringify(invalid)}`, () => {
    assert.throws(() =>
      buildAdjustmentPayload(adjustment(invalid))
    );
  });
}

test("Adjustment preview preserves reserved stock", () => {
  const result = previewAdjustment(
    adjustment(),
    { stockQuantity: 20, reservedQuantity: 4 }
  );

  assert.equal(result.stockAfter, 25);
  assert.equal(result.availableAfter, 21);
});

test("Adjustment cannot remove reserved units", () => {
  assert.throws(() => previewAdjustment(
    adjustment({ type: "damage", quantity: "-17" }),
    { stockQuantity: 20, reservedQuantity: 4 }
  ));
});

test("Each new adjustment gets a unique operation ID", () => {
  assert.notEqual(
    createInventoryForm().operationId,
    createInventoryForm().operationId
  );
});
