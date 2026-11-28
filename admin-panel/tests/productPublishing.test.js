import test from "node:test";
import assert from "node:assert/strict";

import {
  getPublishingErrors,
  getLifecycleActions,
  validateLifecycleResult,
  isUncertainLifecycleError,
  getPublishingError
} from "../src/utils/productPublishing.js";

import {
  createProductForm
} from "../src/utils/productForm.js";

const id = "507f1f77bcf86cd799439011";
const categoryId = "507f1f77bcf86cd799439012";
const parentId = "507f1f77bcf86cd799439013";

function fixture() {
  const form = {
    ...createProductForm(),
    name: "Vitamin C Serum",
    categoryId,
    sku: "SERUM-TEST",
    mrp: "599.00",
    sellingPrice: "499.00",
    gstRate: "18",
    description: "Product description",
    netQuantity: "30 ml"
  };

  const categories = [{
    _id: categoryId,
    isActive: true,
    parentId: null
  }];

  const images = [{
    _id: id,
    isPrimary: true
  }];

  return { form, categories, images };
}

test("Valid product is ready for publishing", () => {
  const { form, categories, images } = fixture();

  assert.deepEqual(
    getPublishingErrors(form, categories, images),
    {}
  );
});

test("Reject missing description", () => {
  const { form, categories, images } = fixture();
  form.description = "";

  assert.ok(
    getPublishingErrors(form, categories, images)
      .description
  );
});

test("Reject missing net quantity", () => {
  const { form, categories, images } = fixture();
  form.netQuantity = "";

  assert.ok(
    getPublishingErrors(form, categories, images)
      .netQuantity
  );
});

test("Reject unconfigured GST", () => {
  const { form, categories, images } = fixture();
  form.gstRate = "";

  assert.ok(
    getPublishingErrors(form, categories, images)
      .gstRate
  );
});

test("Accept explicit zero GST", () => {
  const { form, categories, images } = fixture();
  form.gstRate = "0";

  assert.deepEqual(
    getPublishingErrors(form, categories, images),
    {}
  );
});

test("Accept zero stock", () => {
  const { form, categories, images } = fixture();
  form.stockQuantity = "0";

  assert.deepEqual(
    getPublishingErrors(form, categories, images),
    {}
  );
});

test("Reject missing images", () => {
  const { form, categories } = fixture();

  assert.ok(
    getPublishingErrors(form, categories, []).images
  );
});

test("Reject missing primary image", () => {
  const { form, categories, images } = fixture();
  images[0].isPrimary = false;

  assert.ok(
    getPublishingErrors(form, categories, images)
      .images
  );
});

test("Reject multiple primary images", () => {
  const { form, categories, images } = fixture();
  images.push({ isPrimary: true });

  assert.ok(
    getPublishingErrors(form, categories, images)
      .images
  );
});

test("Reject inactive category", () => {
  const { form, categories, images } = fixture();
  categories[0].isActive = false;

  assert.ok(
    getPublishingErrors(form, categories, images)
      .categoryId
  );
});

test("Reject inactive parent category", () => {
  const { form, categories, images } = fixture();

  categories[0].parentId = parentId;

  categories.push({
    _id: parentId,
    isActive: false
  });

  assert.ok(
    getPublishingErrors(form, categories, images)
      .categoryId
  );
});

test("Accept active parent category", () => {
  const { form, categories, images } = fixture();

  categories[0].parentId = {
    _id: parentId
  };

  categories.push({
    _id: parentId,
    isActive: true
  });

  assert.deepEqual(
    getPublishingErrors(form, categories, images),
    {}
  );
});

test("Draft lifecycle actions", () => {
  assert.deepEqual(
    getLifecycleActions("draft"),
    ["publish", "archive"]
  );
});

test("Published lifecycle actions", () => {
  assert.deepEqual(
    getLifecycleActions("published"),
    ["unpublish", "archive"]
  );
});

test("Archived product has no lifecycle actions", () => {
  assert.deepEqual(
    getLifecycleActions("archived"),
    []
  );
});

test("Unknown status has no lifecycle actions", () => {
  assert.deepEqual(
    getLifecycleActions("unknown"),
    []
  );
});

for (const [action, status] of [
  ["publish", "published"],
  ["unpublish", "draft"],
  ["archive", "archived"]
]) {
  test(`Validate ${action} response`, () => {
    const product = { _id: id, status };

    assert.equal(
      validateLifecycleResult(product, id, action),
      product
    );
  });
}

test("Reject incorrect product status", () => {
  assert.throws(() =>
    validateLifecycleResult(
      { _id: id, status: "draft" },
      id,
      "publish"
    )
  );
});

test("Reject mismatched product ID", () => {
  assert.throws(() =>
    validateLifecycleResult(
      { _id: categoryId, status: "published" },
      id,
      "publish"
    )
  );
});

test("Network failure is uncertain", () => {
  assert.equal(
    isUncertainLifecycleError(new Error("Network")),
    true
  );
});

test("Server failure is uncertain", () => {
  assert.equal(
    isUncertainLifecycleError({
      response: { status: 503 }
    }),
    true
  );
});

test("Validation rejection is not uncertain", () => {
  assert.equal(
    isUncertainLifecycleError({
      response: { status: 400 }
    }),
    false
  );
});

test("Map pending image cleanup error", () => {
  assert.match(
    getPublishingError({
      response: {
        status: 409,
        data: {
          code: "PRODUCT_IMAGE_CLEANUP_PENDING"
        }
      }
    }),
    /cleanup is pending/i
  );
});

test("Uncertain error requires reload", () => {
  assert.match(
    getPublishingError(new Error("Network")),
    /reload/i
  );
});

test("Do not expose raw error information", () => {
  const message = getPublishingError(
    new Error("Sensitive internal URL")
  );

  assert.ok(!message.includes("Sensitive"));
});
