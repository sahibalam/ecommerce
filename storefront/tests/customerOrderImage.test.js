import test from "node:test";
import assert from "node:assert/strict";

import {
  normalizeCustomerOrderImage
} from "../src/utils/customerOrderImage.js";

const validImage = {
  url: "https://example.com/product.webp?signature=test",
  altText: "Vitamin C Face Serum"
};

test("valid HTTPS image is accepted", () => {
  assert.deepEqual(
    normalizeCustomerOrderImage(validImage),
    validImage
  );
});

test("signed URL query parameters are preserved", () => {
  const image = {
    url: "https://example.com/product.webp?X-Amz-Signature=abc&X-Amz-Expires=900",
    altText: "Product"
  };

  assert.equal(
    normalizeCustomerOrderImage(image).url,
    image.url
  );
});

test("missing images return null", () => {
  for (const image of [
    null,
    undefined,
    "",
    {},
    123
  ]) {
    assert.equal(
      normalizeCustomerOrderImage(image),
      null
    );
  }
});

test("unsafe image protocols are rejected", () => {
  for (const url of [
    "http://example.com/image.webp",
    "javascript:alert(1)",
    "data:image/png;base64,test",
    "file:///private/image.webp",
    "blob:https://example.com/test"
  ]) {
    assert.equal(
      normalizeCustomerOrderImage({ url }),
      null
    );
  }
});

test("embedded URL credentials are rejected", () => {
  assert.equal(
    normalizeCustomerOrderImage({
      url: "https://user:password@example.com/image.webp"
    }),
    null
  );
});

test("invalid image URLs are rejected", () => {
  assert.equal(
    normalizeCustomerOrderImage({
      url: "invalid-url"
    }),
    null
  );
});

test("oversized image URLs are rejected", () => {
  assert.equal(
    normalizeCustomerOrderImage({
      url: "https://example.com/" + "a".repeat(9000)
    }),
    null
  );
});

test("missing alt text returns empty string", () => {
  assert.equal(
    normalizeCustomerOrderImage({
      url: validImage.url
    }).altText,
    ""
  );
});

test("alt text is trimmed and length limited", () => {
  const result = normalizeCustomerOrderImage({
    url: validImage.url,
    altText: "  " + "a".repeat(300) + "  "
  });

  assert.equal(result.altText.length, 200);
});

test("internal storage metadata is excluded", () => {
  const result = normalizeCustomerOrderImage({
    ...validImage,
    key: "internal-key",
    bucket: "internal-bucket",
    imageSnapshot: {}
  });

  assert.deepEqual(result, validImage);
});
