import test from "node:test";
import assert from "node:assert/strict";

import {
  SKIN_TYPES,
  HAIR_TYPES,
  addDetailItem,
  removeDetailItem,
  toggleDetailItem,
  createSeoPreview
} from "../src/utils/productDetails.js";

import {
  createProductForm,
  buildProductPayload
} from "../src/utils/productForm.js";

test("Skin type suggestions available", () => {
  assert.ok(SKIN_TYPES.includes("Sensitive"));
});

test("Hair type suggestions available", () => {
  assert.ok(HAIR_TYPES.includes("Curly"));
});

test("Add custom detail", () => {
  assert.deepEqual(
    addDetailItem([], "Sensitive"),
    ["Sensitive"]
  );
});

test("Trim custom detail", () => {
  assert.deepEqual(
    addDetailItem([], "  Dry  "),
    ["Dry"]
  );
});

test("Reject blank detail", () => {
  assert.throws(() => addDetailItem([], " "));
});

test("Reject duplicate detail", () => {
  assert.throws(() =>
    addDetailItem(["Dry"], "Dry")
  );
});

test("Reject case-insensitive duplicate", () => {
  assert.throws(() =>
    addDetailItem(["Dry"], "dry")
  );
});

test("Reject excessive detail length", () => {
  assert.throws(() =>
    addDetailItem([], "a".repeat(81))
  );
});

test("Accept maximum detail length", () => {
  assert.equal(
    addDetailItem([], "a".repeat(80)).length,
    1
  );
});

test("Reject excessive detail count", () => {
  assert.throws(() =>
    addDetailItem(["Dry"], "Oily", 1)
  );
});

test("Add operation preserves original array", () => {
  const original = ["Dry"];

  addDetailItem(original, "Oily");

  assert.deepEqual(original, ["Dry"]);
});

test("Remove detail", () => {
  assert.deepEqual(
    removeDetailItem(["Dry", "Oily"], "Dry"),
    ["Oily"]
  );
});

test("Remove unknown detail safely", () => {
  assert.deepEqual(
    removeDetailItem(["Dry"], "Unknown"),
    ["Dry"]
  );
});

test("Toggle selected detail off", () => {
  assert.deepEqual(
    toggleDetailItem(["Dry"], "Dry"),
    []
  );
});

test("Toggle unselected detail on", () => {
  assert.deepEqual(
    toggleDetailItem(["Dry"], "Oily"),
    ["Dry", "Oily"]
  );
});

test("Accept 500 character product benefit", () => {
  assert.equal(
    addDetailItem([], "a".repeat(500), 30, 500)
      .length,
    1
  );
});

test("Reject oversized product benefit", () => {
  assert.throws(() =>
    addDetailItem([], "a".repeat(501), 30, 500)
  );
});

test("Use explicit SEO title and description", () => {
  const result = createSeoPreview({
    name: "Face Serum",
    seoTitle: "Vitamin C Serum",
    seoDescription: "Hydrating serum"
  }, "face-serum");

  assert.equal(result.title, "Vitamin C Serum");
  assert.equal(result.description, "Hydrating serum");
  assert.equal(result.path, "/products/face-serum");
});

test("SEO preview falls back to product information", () => {
  const result = createSeoPreview({
    name: "Face Serum",
    shortDescription: "Daily skincare"
  });

  assert.equal(result.title, "Face Serum");
  assert.equal(result.description, "Daily skincare");
});

test("SEO preview handles empty fields", () => {
  const result = createSeoPreview({});

  assert.equal(result.title, "Product title");
  assert.equal(result.path, "/products/product-slug");
});

test("SEO preview trims whitespace", () => {
  assert.equal(
    createSeoPreview({
      seoTitle: "  Serum  "
    }).title,
    "Serum"
  );
});

test("Additional details are preserved in product payload", () => {
  const form = {
    ...createProductForm(),
    name: "Vitamin C Serum",
    categoryId: "507f1f77bcf86cd799439011",
    mrp: "599",
    sellingPrice: "499",
    sku: "SERUM-TEST-001",
    skinTypes: ["Dry", "Sensitive"],
    hairTypes: [],
    ingredients: "Vitamin C, Aloe Vera",
    benefits: ["Hydration"],
    howToUse: "Apply daily",
    safetyInstructions: "External use only",
    shelfLife: "24 months",
    countryOfOrigin: "India",
    manufacturer: "Example manufacturer",
    seoTitle: "Vitamin C Serum",
    seoDescription: "Daily skincare serum",
    isFeatured: true,
    isBestSeller: false,
    isNewArrival: true
  };

  const payload = buildProductPayload(form);

  for (const key of [
    "skinTypes",
    "hairTypes",
    "ingredients",
    "benefits",
    "howToUse",
    "safetyInstructions",
    "shelfLife",
    "countryOfOrigin",
    "manufacturer",
    "seoTitle",
    "seoDescription",
    "isFeatured",
    "isBestSeller",
    "isNewArrival"
  ]) {
    assert.deepEqual(payload[key], form[key], key);
  }

  assert.equal(
    Object.hasOwn(payload, "status"),
    false
  );
});

test("Additional details hydrate from saved product", () => {
  const form = createProductForm({
    skinTypes: ["Dry"],
    benefits: ["Hydration"],
    ingredients: "Aloe Vera",
    seoTitle: "Face Serum",
    isFeatured: true,
    isNewArrival: true
  });

  assert.deepEqual(form.skinTypes, ["Dry"]);
  assert.deepEqual(form.benefits, ["Hydration"]);
  assert.equal(form.ingredients, "Aloe Vera");
  assert.equal(form.seoTitle, "Face Serum");
  assert.equal(form.isFeatured, true);
  assert.equal(form.isNewArrival, true);
});
