import test from "node:test";
import assert from "node:assert/strict";

import {
  getInitialVariant,
  getVariantLabel,
  selectVariant,
  getPurchaseDetails,
  getProductImage,
  normalizeQuantity,
  getRelatedProducts
} from "../../src/utils/productSelection.js";

const small = {
  id: "small",
  options: [{ name: "Size", value: "15 ml" }],
  sellingPrice: 29900,
  mrp: 39900,
  inStock: true,
  netQuantity: "15 ml",
  sku: "SERUM-15",
  imageId: "image-small"
};

const medium = {
  id: "medium",
  options: [{ name: "Size", value: "30 ml" }],
  sellingPrice: 49900,
  mrp: 59900,
  inStock: false,
  netQuantity: "30 ml",
  sku: "SERUM-30"
};

const large = {
  id: "large",
  options: [
    { name: "Size", value: "50 ml" },
    { name: "Shade", value: "Natural" }
  ],
  sellingPrice: 74900,
  mrp: 99900,
  inStock: true,
  netQuantity: "50 ml",
  sku: "SERUM-50"
};

const images = [
  { id: "image-main", isPrimary: true },
  { id: "image-small", isPrimary: false }
];

const variable = {
  id: "variable",
  productType: "variable",
  variants: [medium, small, large],
  images,
  inStock: true
};

const simple = {
  id: "simple",
  productType: "simple",
  variants: [],
  images,
  price: { min: 49900, minMrp: 59900 },
  inStock: true,
  netQuantity: "30 ml",
  sku: "SIMPLE-30"
};

test("Simple product has no initial variant", () => {
  assert.equal(getInitialVariant(simple), null);
});

test("First in-stock variant selected", () => {
  assert.equal(getInitialVariant(variable), small);
});

test("All sold out variants remain viewable", () => {
  assert.equal(
    getInitialVariant({
      ...variable,
      variants: [medium]
    }),
    medium
  );
});

test("Empty variant list returns null", () => {
  assert.equal(
    getInitialVariant({ ...variable, variants: [] }),
    null
  );
});

test("Valid variant selection", () => {
  assert.equal(selectVariant(variable, "large"), large);
});

test("Sold out variant cannot be selected", () => {
  assert.equal(selectVariant(variable, "medium")?.id, "medium");
});

test("Unknown variant rejected", () => {
  assert.equal(selectVariant(variable, "unknown"), null);
});

test("Simple product rejects variant selection", () => {
  assert.equal(selectVariant(simple, "small"), null);
});

test("Multiple option names displayed", () => {
  assert.equal(
    getVariantLabel(large),
    "Size: 50 ml / Shade: Natural"
  );
});

test("Simple product pricing", () => {
  const result = getPurchaseDetails(simple, null);
  assert.equal(result.sellingPrice, 49900);
  assert.equal(result.mrp, 59900);
  assert.equal(result.savings, 10000);
  assert.equal(result.discount, 16);
});

test("Variant-specific pricing", () => {
  const result = getPurchaseDetails(variable, large);
  assert.equal(result.sellingPrice, 74900);
  assert.equal(result.mrp, 99900);
  assert.equal(result.netQuantity, "50 ml");
  assert.equal(result.sku, "SERUM-50");
});

test("Variant-specific stock status", () => {
  assert.equal(
    getPurchaseDetails(variable, medium).inStock,
    false
  );
});

test("Missing variant cannot be purchased", () => {
  const result = getPurchaseDetails(variable, null);
  assert.equal(result.inStock, false);
  assert.equal(result.sellingPrice, null);
});

test("Sold out simple product", () => {
  assert.equal(
    getPurchaseDetails({
      ...simple,
      inStock: false
    }, null).inStock,
    false
  );
});

test("Invalid price rejected", () => {
  assert.throws(() =>
    getPurchaseDetails(variable, {
      ...small,
      sellingPrice: 50000
    })
  );
});

test("Equal MRP and selling price", () => {
  const result = getPurchaseDetails(variable, {
    ...small,
    mrp: small.sellingPrice
  });
  assert.equal(result.savings, 0);
  assert.equal(result.discount, 0);
});

test("Variant image receives priority", () => {
  assert.equal(
    getProductImage(variable, small).id,
    "image-small"
  );
});

test("Missing variant image falls back to primary", () => {
  assert.equal(
    getProductImage(variable, large).id,
    "image-main"
  );
});

test("Simple product primary image", () => {
  assert.equal(
    getProductImage(simple, null).id,
    "image-main"
  );
});

test("Missing primary falls back to first image", () => {
  assert.equal(
    getProductImage({
      images: [{ id: "first" }]
    }, null).id,
    "first"
  );
});

test("Empty gallery supported", () => {
  assert.equal(getProductImage({ images: [] }), null);
});

test("Quantity minimum is one", () => {
  assert.equal(normalizeQuantity(0), 1);
  assert.equal(normalizeQuantity(-5), 1);
});

test("Quantity maximum is ten", () => {
  assert.equal(normalizeQuantity(11), 10);
  assert.equal(normalizeQuantity(100), 10);
});

test("Valid quantity preserved", () => {
  assert.equal(normalizeQuantity(4), 4);
});

test("Invalid quantity normalized", () => {
  for (const value of [NaN, Infinity, 1.5, "2", null]) {
    assert.equal(normalizeQuantity(value), 1);
  }
});

test("Related products exclude current product", () => {
  assert.deepEqual(
    getRelatedProducts([simple, variable], "simple"),
    [variable]
  );
});

test("Related products are deduplicated", () => {
  assert.deepEqual(
    getRelatedProducts([variable, variable], "simple"),
    [variable]
  );
});

test("Related products limited to four", () => {
  const items = Array.from(
    { length: 8 },
    (_, index) => ({ id: String(index) })
  );

  assert.equal(getRelatedProducts(items, "none").length, 4);
});
