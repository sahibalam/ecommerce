const test = require("node:test");
const assert = require("node:assert/strict");

const {
  selectCartImage
} = require("../../src/services/cartImageService");

const {
  calculateLine
} = require("../../src/services/cartPricingService");

const primary = {
  _id: "aaaaaaaaaaaaaaaaaaaaaaaa",
  isPrimary: true
};

const secondary = {
  _id: "bbbbbbbbbbbbbbbbbbbbbbbb",
  isPrimary: false
};

const product = {
  name: "Private draft product",
  slug: "private-draft-product",
  status: "draft",
  images: [primary, secondary]
};

test("Simple product uses primary image", () => {
  assert.equal(selectCartImage(product), primary);
});

test("Variant uses its assigned image", () => {
  assert.equal(
    selectCartImage(product, {
      imageId: secondary._id
    }),
    secondary
  );
});

test("Missing variant image falls back to primary", () => {
  assert.equal(
    selectCartImage(product, {
      imageId: "cccccccccccccccccccccccc"
    }),
    primary
  );
});

test("Product without images returns null", () => {
  assert.equal(selectCartImage({ images: [] }), null);
});

test("Draft product does not disclose private details", () => {
  const result = calculateLine({
    productId: primary._id,
    variantId: null,
    quantity: 1
  }, product, null, true);

  assert.equal(result.available, false);
  assert.equal(result.name, "Unavailable product");
  assert.equal(result.slug, "");
  assert.equal(result.unitPrice, null);
  assert.equal(result.image, null);
});

test("Inactive category hides product details", () => {
  const result = calculateLine({
    productId: primary._id,
    variantId: null,
    quantity: 1
  }, {
    ...product,
    status: "published"
  }, null, false);

  assert.equal(result.available, false);
  assert.equal(result.name, "Unavailable product");
  assert.equal(result.slug, "");
});
