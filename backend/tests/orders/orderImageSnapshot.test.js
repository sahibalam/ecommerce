const test = require("node:test");
const assert = require("node:assert/strict");

const {
  normalizeOrderImage,
  createOrderImageSnapshot
} = require("../../src/services/orderImageSnapshot");

const productId = "aaaaaaaaaaaaaaaaaaaaaaaa";
const primaryId = "bbbbbbbbbbbbbbbbbbbbbbbb";
const variantImageId = "cccccccccccccccccccccccc";

const primary = {
  _id: primaryId,
  key: `products/${productId}/${primaryId}.webp`,
  altText: "Vitamin C Face Serum",
  isPrimary: true
};

const variantImage = {
  _id: variantImageId,
  key: `products/${productId}/${variantImageId}.webp`,
  altText: "Serum variant",
  isPrimary: false
};

const product = {
  _id: productId,
  status: "published",
  images: [primary, variantImage]
};

test("selects primary product image", () => {
  assert.deepEqual(
    createOrderImageSnapshot(product, null),
    {
      key: primary.key,
      altText: primary.altText
    }
  );
});

test("prioritizes matching variant image", () => {
  const result = createOrderImageSnapshot(product, {
    productId,
    imageId: variantImageId
  });

  assert.equal(result.key, variantImage.key);
});

test("falls back when variant image is missing", () => {
  const result = createOrderImageSnapshot(product, {
    productId,
    imageId: "dddddddddddddddddddddddd"
  });

  assert.equal(result.key, primary.key);
});

test("ignores variant belonging to another product", () => {
  const result = createOrderImageSnapshot(product, {
    productId: "eeeeeeeeeeeeeeeeeeeeeeee",
    imageId: variantImageId
  });

  assert.equal(result.key, primary.key);
});

test("uses first image when primary is unavailable", () => {
  const result = createOrderImageSnapshot({
    ...product,
    images: [variantImage]
  });

  assert.equal(result.key, variantImage.key);
});

test("returns null when no image exists", () => {
  assert.equal(
    createOrderImageSnapshot({
      ...product,
      images: []
    }),
    null
  );
});

test("returns null for unpublished product", () => {
  assert.equal(
    createOrderImageSnapshot({
      ...product,
      status: "draft"
    }),
    null
  );
});

test("rejects image key belonging to another product", () => {
  assert.equal(
    normalizeOrderImage(productId, {
      key: `products/eeeeeeeeeeeeeeeeeeeeeeee/${primaryId}.webp`
    }),
    null
  );
});

test("rejects external URLs and invalid storage keys", () => {
  for (const key of [
    "https://example.com/image.webp",
    "../image.webp",
    "pending/image.webp",
    primary.key + "?signature=test"
  ]) {
    assert.equal(
      normalizeOrderImage(productId, { key }),
      null
    );
  }
});

test("does not preserve temporary URLs or extra fields", () => {
  assert.deepEqual(
    normalizeOrderImage(productId, {
      ...primary,
      url: "https://example.com/image.webp",
      expiresAt: new Date()
    }),
    {
      key: primary.key,
      altText: primary.altText
    }
  );
});
