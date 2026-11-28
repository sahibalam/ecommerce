import test from "node:test";
import assert from "node:assert/strict";

import {
  validateImageSelection,
  sortProductImages,
  moveImage,
  validateAltText,
  previewRefreshDelay,
  getImageError
} from "../src/utils/productImages.js";

const file = new File(
  ["image bytes"],
  "serum.png",
  { type: "image/png" }
);

const images = [
  { _id: "c", displayOrder: 2 },
  { _id: "a", displayOrder: 0 },
  { _id: "b", displayOrder: 1 }
];

test("Accept valid image selection", () => {
  assert.equal(validateImageSelection([file], 0), "");
});

test("Accept exactly ten total images", () => {
  assert.equal(validateImageSelection([file], 9), "");
});

test("Reject more than ten images", () => {
  assert.ok(validateImageSelection([file], 10));
});

test("Reject oversized batch", () => {
  assert.ok(
    validateImageSelection(Array(11).fill(file), 0)
  );
});

test("Reject empty selection", () => {
  assert.ok(validateImageSelection([], 0));
});

test("Reject invalid existing count", () => {
  assert.ok(validateImageSelection([file], -1));
});

test("Reject unsupported image", () => {
  const invalid = new File(
    ["bytes"],
    "image.gif",
    { type: "image/gif" }
  );

  assert.ok(
    validateImageSelection([file, invalid], 0)
  );
});

test("Reject oversized image", () => {
  const large = new File(
    [new Uint8Array(5242881)],
    "large.png",
    { type: "image/png" }
  );

  assert.ok(validateImageSelection([large], 0));
});

test("Sort by display order", () => {
  assert.deepEqual(
    sortProductImages(images).map(image => image._id),
    ["a", "b", "c"]
  );
});

test("Sorting does not mutate original array", () => {
  sortProductImages(images);

  assert.equal(images[0]._id, "c");
});

test("Move image left", () => {
  assert.deepEqual(
    moveImage(images, "b", -1),
    ["b", "a", "c"]
  );
});

test("Move image right", () => {
  assert.deepEqual(
    moveImage(images, "b", 1),
    ["a", "c", "b"]
  );
});

test("First image cannot move further left", () => {
  assert.deepEqual(
    moveImage(images, "a", -1),
    ["a", "b", "c"]
  );
});

test("Last image cannot move further right", () => {
  assert.deepEqual(
    moveImage(images, "c", 1),
    ["a", "b", "c"]
  );
});

test("Reject unknown image ID", () => {
  assert.throws(() =>
    moveImage(images, "unknown", 1)
  );
});

test("Reject invalid movement", () => {
  assert.throws(() =>
    moveImage(images, "a", 2)
  );
});

test("Accept optional blank alt text", () => {
  assert.equal(validateAltText(""), "");
});

test("Accept 200 character alt text", () => {
  assert.equal(validateAltText("a".repeat(200)), "");
});

test("Reject oversized alt text", () => {
  assert.ok(validateAltText("a".repeat(201)));
});

test("Reject non-string alt text", () => {
  assert.ok(validateAltText(null));
});

test("Refresh preview before expiry", () => {
  assert.equal(previewRefreshDelay(600), 480000);
});

test("Handle invalid preview expiry", () => {
  assert.equal(previewRefreshDelay(undefined), 60000);
});

test("Map backend image limit error", () => {
  assert.equal(
    getImageError({
      response: {
        data: { code: "PRODUCT_IMAGE_LIMIT" }
      }
    }),
    "Maximum 10 product images allowed."
  );
});

test("Preserve wrapped backend confirmation error", () => {
  assert.match(
    getImageError({
      cause: {
        response: {
          data: { code: "INVALID_PRODUCT_IMAGE" }
        }
      }
    }),
    /could not be verified/
  );
});

test("Explain uncertain confirmation", () => {
  assert.match(
    getImageError({ stage: "verifying" }),
    /Do not upload the same image again/
  );
});

test("Unknown errors do not expose signed URLs", () => {
  const message = getImageError(
    new Error("https://example.com/private-signature")
  );

  assert.ok(!message.includes("private-signature"));
});
