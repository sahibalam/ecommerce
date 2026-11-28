const { test } = require("node:test");

const assert = require("node:assert/strict");

const mongoose = require("mongoose");

const validation =
  require("../../src/validators/imageManagementValidation");

const Cleanup =
  require("../../src/models/ProductImageCleanup");

const first = "507f1f77bcf86cd799439011";
const second = "507f1f77bcf86cd799439012";

const updateCases = [
  ["Accept alt text", {altText: "Face serum"}, true],
  ["Accept empty alt text", {altText: ""}, true],
  ["Accept primary selection", {isPrimary: true}, true],
  ["Accept both fields", {
    altText: "Serum",
    isPrimary: true
  }, true],
  ["Reject empty update", {}, false],
  ["Reject oversized alt text", {
    altText: "a".repeat(201)
  }, false],
  ["Reject null alt text", {altText: null}, false],
  ["Reject clearing primary", {isPrimary: false}, false],
  ["Reject string boolean", {isPrimary: "true"}, false],
  ["Reject arbitrary key", {key: "unsafe"}, false],
  ["Reject direct display order", {displayOrder: 2}, false],
  ["Reject arbitrary image ID", {_id: first}, false]
];

for (const [name, input, expected] of updateCases) {
  test(name, () => {
    assert.equal(
      validation.updateImage.safeParse(input).success,
      expected
    );
  });
}

const orderCases = [
  ["Accept single image", [first], true],
  ["Accept complete order", [second, first], true],
  ["Reject empty order", [], false],
  ["Reject duplicate IDs", [first, first], false],
  ["Reject invalid ID", ["invalid"], false],
  ["Reject null ID", [null], false],
  ["Reject case-insensitive duplicates", [
    first,
    first.toUpperCase()
  ], false],
  ["Reject more than ten IDs", Array.from(
    {length: 11},
    () => String(new mongoose.Types.ObjectId())
  ), false]
];

for (const [name, imageIds, expected] of orderCases) {
  test(name, () => {
    assert.equal(
      validation.reorderImages.safeParse({
        imageIds
      }).success,
      expected
    );
  });
}

test("Reject arbitrary reorder fields", () => {
  assert.equal(
    validation.reorderImages.safeParse({
      imageIds: [first],
      key: "unsafe"
    }).success,
    false
  );
});

test("Accept empty deletion body", () => {
  assert.equal(
    validation.emptyBody.safeParse({}).success,
    true
  );
});

test("Reject client-controlled deletion key", () => {
  assert.equal(
    validation.emptyBody.safeParse({
      key: "products/unsafe.webp"
    }).success,
    false
  );
});

function cleanup(overrides = {}) {
  return new Cleanup({
    productId: first,
    imageId: second,
    key: `products/${first}/${second}.webp`,
    ...overrides
  });
}

test("Valid durable cleanup record", async () => {
  const item = cleanup();

  await item.validate();

  assert.equal(item.status, "pending");
  assert.equal(item.attempts, 0);
  assert.equal(item.purgeAt, null);
});

test("Reject mismatched storage key", async () => {
  await assert.rejects(
    cleanup({
      key: `products/${second}/${first}.webp`
    }).validate()
  );
});

test("Reject arbitrary storage prefix", async () => {
  await assert.rejects(
    cleanup({
      key: "branding/unsafe.webp"
    }).validate()
  );
});

test("Pending cleanup cannot expire", async () => {
  await assert.rejects(
    cleanup({
      purgeAt: new Date()
    }).validate()
  );
});

test("Completed cleanup requires timestamp", async () => {
  await assert.rejects(
    cleanup({
      status: "completed"
    }).validate()
  );
});

test("Valid completed cleanup", async () => {
  await cleanup({
    status: "completed",
    completedAt: new Date(),
    purgeAt: new Date(Date.now() + 86400000)
  }).validate();
});

test("Reject invalid attempt count", async () => {
  await assert.rejects(
    cleanup({attempts: -1}).validate()
  );
});
