const test = require("node:test");
const assert = require("node:assert/strict");

const {
  buildProductCounts,
  getPrimaryImage,
  attachProductThumbnails
} = require("../../src/services/productListPresentation");

const id = "507f1f77bcf86cd799439011";
const imageId = "507f1f77bcf86cd799439012";

function fixture() {
  return {
    _id: id,
    name: "Test Serum",
    images: [{
      key: `products/${id}/${imageId}.webp`,
      isPrimary: true,
      altText: "Serum bottle"
    }]
  };
}

test("Empty product counts", () => {
  assert.deepEqual(buildProductCounts(), {
    total: 0,
    draft: 0,
    published: 0,
    archived: 0
  });
});

test("Aggregate all product statuses", () => {
  assert.deepEqual(buildProductCounts([
    { _id: "draft", count: 3 },
    { _id: "published", count: 5 },
    { _id: "archived", count: 2 }
  ]), {
    total: 10,
    draft: 3,
    published: 5,
    archived: 2
  });
});

test("Missing statuses default to zero", () => {
  assert.equal(
    buildProductCounts([
      { _id: "draft", count: 2 }
    ]).published,
    0
  );
});

test("Reject invalid status", () => {
  assert.throws(() =>
    buildProductCounts([
      { _id: "invalid", count: 1 }
    ])
  );
});

test("Reject negative count", () => {
  assert.throws(() =>
    buildProductCounts([
      { _id: "draft", count: -1 }
    ])
  );
});

test("Reject fractional count", () => {
  assert.throws(() =>
    buildProductCounts([
      { _id: "draft", count: 1.5 }
    ])
  );
});

test("Select primary image", () => {
  const product = fixture();

  assert.equal(
    getPrimaryImage(product),
    product.images[0]
  );
});

test("No images returns null", () => {
  assert.equal(getPrimaryImage({ images: [] }), null);
});

test("No primary image returns null", () => {
  const product = fixture();
  product.images[0].isPrimary = false;

  assert.equal(getPrimaryImage(product), null);
});

test("Multiple primary images rejected", () => {
  const product = fixture();
  product.images.push(product.images[0]);

  assert.equal(getPrimaryImage(product), null);
});

test("Reject image belonging to another product", () => {
  const product = fixture();

  product.images[0].key =
    `products/${imageId}/${id}.webp`;

  assert.equal(getPrimaryImage(product), null);
});

test("Reject pending upload key", () => {
  const product = fixture();

  product.images[0].key =
    `uploads/pending/${id}/${imageId}`;

  assert.equal(getPrimaryImage(product), null);
});

test("Reject non-WebP key", () => {
  const product = fixture();

  product.images[0].key =
    `products/${id}/${imageId}.png`;

  assert.equal(getPrimaryImage(product), null);
});

test("Attach signed primary image", async () => {
  const product = fixture();

  const [item] = await attachProductThumbnails(
    [product],
    async key => {
      assert.equal(key, product.images[0].key);
      return "https://example.invalid/signed";
    },
    600
  );

  assert.equal(
    item.thumbnail.previewUrl,
    "https://example.invalid/signed"
  );

  assert.equal(item.thumbnail.expiresIn, 600);
  assert.equal(item.thumbnail.altText, "Serum bottle");
});

test("Storage failure preserves product listing", async () => {
  const [item] = await attachProductThumbnails(
    [fixture()],
    async () => {
      throw new Error("Storage unavailable");
    },
    600
  );

  assert.equal(item.thumbnail, null);
  assert.equal(item.name, "Test Serum");
});

test("Products without images are not signed", async () => {
  const [item] = await attachProductThumbnails(
    [{ _id: id, images: [] }],
    async () => {
      assert.fail("Signing must not be called");
    },
    600
  );

  assert.equal(item.thumbnail, null);
});

test("Presentation preserves original product", async () => {
  const product = fixture();

  await attachProductThumbnails(
    [product],
    async () => "https://example.invalid/signed",
    600
  );

  assert.ok(!("thumbnail" in product));
});
