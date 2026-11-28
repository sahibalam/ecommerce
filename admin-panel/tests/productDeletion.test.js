import test from "node:test";
import assert from "node:assert/strict";

import {
  getDeletionEligibility,
  canConfirmDeletion,
  validateDeletionResult,
  isUncertainDeletionError,
  getDeletionError
} from "../src/utils/productDeletion.js";

const id = "507f1f77bcf86cd799439011";

const draft = {
  _id: id,
  status: "draft",
  publishedAt: null,
  images: [],
  sku: "SERUM-001"
};

test("Eligible never-published draft", () => {
  assert.equal(getDeletionEligibility(draft).allowed, true);
});

for (const [name, changes] of [
  ["Published product", { status: "published" }],
  ["Archived product", { status: "archived" }],
  ["Unknown status", { status: "unknown" }],
  ["Previously published draft", { publishedAt: new Date() }],
  ["Missing publication history", { publishedAt: undefined }],
  ["Draft containing images", { images: [{}] }],
  ["Missing image information", { images: undefined }],
  ["Null image information", { images: null }],
  ["Invalid product ID", { _id: "invalid" }],
  ["Missing SKU", { sku: undefined }],
  ["Invalid SKU", { sku: "invalid sku" }]
]) {
  test(`${name} cannot be deleted`, () => {
    assert.equal(
      getDeletionEligibility({ ...draft, ...changes }).allowed,
      false
    );
  });
}

test("Missing product rejected", () => {
  assert.equal(getDeletionEligibility(null).allowed, false);
});

test("Exact SKU confirmation accepted", () => {
  assert.equal(canConfirmDeletion(draft, "SERUM-001"), true);
});

for (const value of [
  "",
  "SERUM",
  "serum-001",
  "SERUM-002",
  " SERUM-001",
  "SERUM-001 ",
  null
]) {
  test(`Incorrect confirmation rejected: ${JSON.stringify(value)}`, () => {
    assert.equal(canConfirmDeletion(draft, value), false);
  });
}

test("Correct SKU cannot bypass eligibility", () => {
  assert.equal(
    canConfirmDeletion(
      { ...draft, status: "published" },
      draft.sku
    ),
    false
  );
});

test("Matching deletion response accepted", () => {
  assert.equal(validateDeletionResult({ id }, id), true);
});

test("Mismatched deletion response rejected", () => {
  assert.throws(() =>
    validateDeletionResult({ id: "incorrect" }, id)
  );
});

test("Missing deletion response rejected", () => {
  assert.throws(() => validateDeletionResult(null, id));
});

test("Network failure is uncertain", () => {
  assert.equal(isUncertainDeletionError(new Error()), true);
});

test("Server failure is uncertain", () => {
  assert.equal(
    isUncertainDeletionError({ response: { status: 503 } }),
    true
  );
});

test("Missing product requires reconciliation", () => {
  assert.equal(
    isUncertainDeletionError({ response: { status: 404 } }),
    true
  );
});

test("Business conflict is not uncertain", () => {
  assert.equal(
    isUncertainDeletionError({ response: { status: 409 } }),
    false
  );
});

test("Pending cleanup error mapped", () => {
  assert.match(
    getDeletionError({
      response: {
        status: 409,
        data: { code: "PRODUCT_IMAGE_CLEANUP_PENDING" }
      }
    }),
    /cleanup is pending/
  );
});

test("Active upload error mapped", () => {
  assert.match(
    getDeletionError({
      response: {
        status: 409,
        data: { code: "PRODUCT_HAS_ACTIVE_UPLOADS" }
      }
    }),
    /Unfinished image uploads/
  );
});

test("Uncertain error requires reconciliation", () => {
  assert.match(getDeletionError(new Error()), /Reload/);
});

test("Raw server errors are not exposed", () => {
  assert.equal(
    getDeletionError({
      response: {
        status: 400,
        data: { message: "Internal database information" }
      }
    }),
    "Unable to delete this product."
  );
});
