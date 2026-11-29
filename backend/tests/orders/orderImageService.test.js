const test = require("node:test");
const assert = require("node:assert/strict");

const {
  resolveImageReference,
  signImage,
  resolveOrderImages
} = require("../../src/services/orderImageService");

const productId = "aaaaaaaaaaaaaaaaaaaaaaaa";
const primaryId = "bbbbbbbbbbbbbbbbbbbbbbbb";
const variantImageId = "cccccccccccccccccccccccc";
const variantId = "dddddddddddddddddddddddd";

const primary = {
  _id: primaryId,
  key: `products/${productId}/${primaryId}.webp`,
  altText: "Primary image",
  isPrimary: true
};

const variantImage = {
  _id: variantImageId,
  key: `products/${productId}/${variantImageId}.webp`,
  altText: "Variant image"
};

const product = {
  _id: productId,
  status: "published",
  images: [primary, variantImage]
};

const variant = {
  _id: variantId,
  productId,
  imageId: variantImageId
};

test("existing order resolves primary catalog image", () => {
  const result = resolveImageReference(
    { productId },
    product
  );

  assert.equal(result.key, primary.key);
});

test("existing order resolves matching variant image", () => {
  const result = resolveImageReference(
    { productId, variantId },
    product,
    variant
  );

  assert.equal(result.key, variantImage.key);
});

test("saved snapshot has priority over catalog", () => {
  const result = resolveImageReference(
    {
      productId,
      imageSnapshot: variantImage
    },
    product
  );

  assert.equal(result.key, variantImage.key);
});

test("saved snapshot works without catalog record", () => {
  const result = resolveImageReference({
    productId,
    imageSnapshot: primary
  });

  assert.equal(result.key, primary.key);
});

test("invalid snapshot falls back to catalog", () => {
  const result = resolveImageReference(
    {
      productId,
      imageSnapshot: {
        key: "https://example.com/image.webp"
      }
    },
    product
  );

  assert.equal(result.key, primary.key);
});

test("rejects unrelated catalog product", () => {
  assert.equal(
    resolveImageReference(
      { productId },
      {
        ...product,
        _id: "eeeeeeeeeeeeeeeeeeeeeeee"
      }
    ),
    null
  );
});

test("ignores unrelated variant", () => {
  const result = resolveImageReference(
    { productId, variantId },
    product,
    {
      ...variant,
      productId: "eeeeeeeeeeeeeeeeeeeeeeee"
    }
  );

  assert.equal(result.key, primary.key);
});

test("missing catalog and snapshot returns null", () => {
  assert.equal(
    resolveImageReference({ productId }),
    null
  );
});

test("unpublished catalog product returns null", () => {
  assert.equal(
    resolveImageReference(
      { productId },
      { ...product, status: "draft" }
    ),
    null
  );
});

test("valid signed URL returns public image fields", async () => {
  const result = await signImage(
    primary,
    async () => "https://example.com/image.webp"
  );

  assert.deepEqual(result, {
    url: "https://example.com/image.webp",
    altText: "Primary image"
  });
});

test("unsafe image URLs are rejected", async () => {
  for (const url of [
    "http://example.com/image.webp",
    "javascript:alert(1)",
    "https://user:password@example.com/image.webp"
  ]) {
    assert.equal(
      await signImage(primary, async () => url),
      null
    );
  }
});

test("signing failure returns null", async () => {
  assert.equal(
    await signImage(primary, async () => {
      throw new Error("Storage unavailable");
    }),
    null
  );
});

test("empty order collection needs no database lookup", async () => {
  assert.deepEqual(
    await resolveOrderImages([]),
    []
  );
});
