import test from "node:test";
import assert from "node:assert/strict";

import {
  productDetailsPath,
  displayValue,
  displayPrice,
  displayDate,
  displayReference,
  getStoredPricing,
  getReadOnlyActions,
  prepareReadOnlyImages
} from "../src/utils/productReadOnly.js";

const id = "507f1f77bcf86cd799439011";
const secondId = "507f1f77bcf86cd799439012";

const signedUrl =
  "https://example-bucket.s3.ap-south-1.amazonaws.com/" +
  "products/test.webp?X-Amz-Signature=test&X-Amz-Expires=600";

function imageData(images) {
  return {
    images,
    previewExpiresIn: 600
  };
}

test("Valid details path", () => {
  assert.equal(
    productDetailsPath(id),
    `/products/${id}`
  );
});

test("Normalize uppercase ID", () => {
  assert.equal(
    productDetailsPath(id.toUpperCase()),
    `/products/${id}`
  );
});

test("Reject invalid details ID", () => {
  assert.throws(() => productDetailsPath("invalid"));
});

test("Display zero without losing value", () => {
  assert.equal(displayValue(0), "0");
});

test("Display enabled flag", () => {
  assert.equal(displayValue(true), "Yes");
});

test("Display disabled flag", () => {
  assert.equal(displayValue(false), "No");
});

test("Display missing value", () => {
  assert.equal(displayValue(null), "Not configured");
});

test("Display blank string", () => {
  assert.equal(displayValue("  "), "Not configured");
});

test("Display normal text", () => {
  assert.equal(displayValue("Serum"), "Serum");
});

test("Reject non-finite number", () => {
  assert.equal(displayValue(NaN), "Not configured");
});

test("Format stored price in rupees", () => {
  assert.equal(displayPrice(49900), "₹499.00");
});

test("Format zero price", () => {
  assert.equal(displayPrice(0), "₹0.00");
});

test("Handle missing cost price", () => {
  assert.equal(displayPrice(null), "Not configured");
});

test("Reject invalid stored price", () => {
  assert.equal(displayPrice(-1), "Not configured");
});

test("Display valid date", () => {
  assert.notEqual(
    displayDate("2026-01-01T10:00:00Z"),
    "Not available"
  );
});

test("Handle invalid date", () => {
  assert.equal(displayDate("invalid"), "Not available");
});

test("Handle missing publication date", () => {
  assert.equal(displayDate(null), "Not available");
});

test("Display populated category", () => {
  assert.equal(
    displayReference({ name: "Skincare" }),
    "Skincare"
  );
});

test("Display inactive category", () => {
  assert.equal(
    displayReference({
      name: "Skincare",
      isActive: false
    }),
    "Skincare (Inactive)"
  );
});

test("Handle missing category", () => {
  assert.equal(
    displayReference(null),
    "Not available"
  );
});

test("Calculate pricing from stored paise", () => {
  const pricing = getStoredPricing({
    mrp: 60000,
    sellingPrice: 50000,
    gstRate: 18
  });

  assert.equal(pricing.discountPaise, 10000);
  assert.equal(
    pricing.taxableAmount + pricing.gstAmount,
    50000
  );
});

test("Explicit zero GST is preserved", () => {
  const pricing = getStoredPricing({
    mrp: 50000,
    sellingPrice: 50000,
    gstRate: 0
  });

  assert.equal(pricing.gstAmount, 0);
});

test("Unconfigured GST remains unknown", () => {
  const pricing = getStoredPricing({
    mrp: 50000,
    sellingPrice: 50000,
    gstRate: null
  });

  assert.equal(pricing.gstAmount, null);
});

test("Invalid pricing handled safely", () => {
  assert.equal(getStoredPricing({}), null);
});

test("Draft details allow editing", () => {
  assert.deepEqual(
    getReadOnlyActions({ _id: id, status: "draft" }),
    ["edit"]
  );
});

test("Published details allow lifecycle actions", () => {
  assert.deepEqual(
    getReadOnlyActions({ _id: id, status: "published" }),
    ["unpublish", "archive"]
  );
});

test("Archived details have no mutation actions", () => {
  assert.deepEqual(
    getReadOnlyActions({ _id: id, status: "archived" }),
    []
  );
});

test("Unknown status has no actions", () => {
  assert.deepEqual(
    getReadOnlyActions({ _id: id, status: "unknown" }),
    []
  );
});

test("Empty gallery accepted", () => {
  assert.deepEqual(
    prepareReadOnlyImages(imageData([])),
    []
  );
});

test("Primary image displayed first", () => {
  const images = prepareReadOnlyImages(imageData([
    { _id: id, displayOrder: 0 },
    { _id: secondId, isPrimary: true, displayOrder: 1 }
  ]));

  assert.equal(images[0]._id, secondId);
});

test("Accept signed S3 image", () => {
  const [image] = prepareReadOnlyImages(imageData([
    { _id: id, previewUrl: signedUrl }
  ]));

  assert.equal(image.previewUrl, signedUrl);
});

test("Reject external image URL", () => {
  const [image] = prepareReadOnlyImages(imageData([
    { _id: id, previewUrl: "https://example.com/test.jpg" }
  ]));

  assert.equal(image.previewUrl, null);
});

test("Reject duplicate image IDs", () => {
  assert.throws(() =>
    prepareReadOnlyImages(imageData([
      { _id: id },
      { _id: id }
    ]))
  );
});

test("Reject invalid image ID", () => {
  assert.throws(() =>
    prepareReadOnlyImages(imageData([
      { _id: "invalid" }
    ]))
  );
});

test("Reject invalid gallery expiry", () => {
  assert.throws(() =>
    prepareReadOnlyImages({
      images: [],
      previewExpiresIn: 0
    })
  );
});

test("Reject excessive gallery size", () => {
  assert.throws(() =>
    prepareReadOnlyImages(
      imageData(Array(11).fill({ _id: id }))
    )
  );
});
