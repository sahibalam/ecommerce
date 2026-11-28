import test from "node:test";
import assert from "node:assert/strict";

import {
  createProductForm,
  getProductSlug,
  validateProductForm,
  buildProductPayload,
  validateProductPublishing
} from "../src/utils/productForm.js";

const categoryId = "507f1f77bcf86cd799439011";
const collectionId = "507f1f77bcf86cd799439012";
const parentId = "507f1f77bcf86cd799439013";

function validForm(overrides = {}) {
  return {
    ...createProductForm(),
    name: "Vitamin C Serum",
    categoryId,
    sku: "serum-001",
    mrp: "599",
    sellingPrice: "499.99",
    ...overrides
  };
}

function publishingForm(overrides = {}) {
  return validForm({
    description: "Hydrating face serum",
    netQuantity: "30 ml",
    gstRate: "18",
    ...overrides
  });
}

function publishingContext(overrides = {}) {
  return {
    category: {
      _id: categoryId,
      isActive: true,
      parentId: null
    },
    images: [
      { isPrimary: true }
    ],
    ...overrides
  };
}

test("New form defaults", () => {
  const form = createProductForm();

  assert.equal(form.gstRate, "");
  assert.equal(form.costPrice, "");
  assert.equal(form.stockQuantity, "0");
  assert.equal(form.lowStockThreshold, "5");
  assert.equal(form.trackInventory, true);
  assert.equal(form.allowBackorders, false);
});

test("Generate product slug automatically", () => {
  assert.equal(
    getProductSlug(validForm()),
    "vitamin-c-serum"
  );
});

test("Accept customized slug", () => {
  assert.equal(
    getProductSlug(validForm({
      customSlug: true,
      slug: " Custom-Serum "
    })),
    "custom-serum"
  );
});

test("Valid incomplete draft", () => {
  assert.deepEqual(
    validateProductForm(validForm()),
    {}
  );
});

for (const [field, value] of [
  ["name", "A"],
  ["name", "a".repeat(201)],
  ["categoryId", "invalid"],
  ["sku", "invalid sku"],
  ["sku", "-ABC"],
  ["mrp", ""],
  ["sellingPrice", "600"],
  ["sellingPrice", "1.999"],
  ["costPrice", "-1"],
  ["gstRate", "101"],
  ["stockQuantity", "-1"],
  ["stockQuantity", "1.5"],
  ["lowStockThreshold", "100000001"],
  ["description", "a".repeat(20001)],
  ["shortDescription", "a".repeat(501)],
  ["seoTitle", "a".repeat(71)],
  ["seoDescription", "a".repeat(161)],
  ["skinTypes", ["Dry", "dry"]],
  ["hairTypes", [""]],
  ["benefits", ["a".repeat(501)]],
  ["collectionIds", [collectionId, collectionId]],
  ["collectionIds", ["invalid"]],
  ["collectionIds", Array(51).fill(collectionId)],
  ["trackInventory", "true"]
]) {
  test(`Reject invalid ${field}: ${JSON.stringify(value).slice(0, 35)}`, () => {
    const errors = validateProductForm(
      validForm({ [field]: value })
    );

    assert.ok(errors[field]);
  });
}

test("Reject invalid customized slug", () => {
  const errors = validateProductForm(
    validForm({
      customSlug: true,
      slug: "invalid/slug"
    })
  );

  assert.ok(errors.slug);
});

test("Reject backorders without inventory tracking", () => {
  const errors = validateProductForm(
    validForm({
      trackInventory: false,
      allowBackorders: true
    })
  );

  assert.ok(errors.allowBackorders);
});

test("Build normalized backend payload", () => {
  const payload = buildProductPayload(
    validForm({
      name: " Vitamin C Serum ",
      collectionIds: [collectionId],
      skinTypes: [" Dry "],
      costPrice: "200.50"
    })
  );

  assert.equal(payload.name, "Vitamin C Serum");
  assert.equal(payload.slug, "vitamin-c-serum");
  assert.equal(payload.sku, "SERUM-001");
  assert.equal(payload.mrp, 59900);
  assert.equal(payload.sellingPrice, 49999);
  assert.equal(payload.costPrice, 20050);
  assert.equal(payload.currency, "INR");
  assert.equal(payload.gstRate, null);
  assert.deepEqual(payload.skinTypes, ["Dry"]);
});

test("Optional cost price and GST remain null", () => {
  const payload = buildProductPayload(validForm());

  assert.equal(payload.costPrice, null);
  assert.equal(payload.gstRate, null);
});

test("Explicit zero GST preserved in payload", () => {
  const payload = buildProductPayload(
    validForm({ gstRate: "0" })
  );

  assert.equal(payload.gstRate, 0);
});

test("Invalid form cannot build payload", () => {
  assert.throws(
    () => buildProductPayload(createProductForm()),
    error => Boolean(error.fields?.name)
  );
});

test("Server-managed fields excluded from payload", () => {
  const payload = buildProductPayload(
    validForm({
      status: "published",
      images: [{ key: "invalid" }],
      publishedAt: new Date(),
      _id: categoryId,
      __v: 2
    })
  );

  for (const field of [
    "status",
    "images",
    "publishedAt",
    "_id",
    "__v",
    "customSlug"
  ]) {
    assert.equal(
      Object.hasOwn(payload, field),
      false
    );
  }
});

test("Existing product hydration", () => {
  const form = createProductForm({
    name: "Face Serum",
    slug: "original-serum",
    categoryId: { _id: categoryId },
    collectionIds: [{ _id: collectionId }],
    mrp: 59900,
    sellingPrice: 49999,
    costPrice: null,
    gstRate: 0,
    sku: "SERUM-001",
    stockQuantity: 15
  });

  assert.equal(form.categoryId, categoryId);
  assert.deepEqual(form.collectionIds, [collectionId]);
  assert.equal(form.mrp, "599.00");
  assert.equal(form.sellingPrice, "499.99");
  assert.equal(form.gstRate, "0");
  assert.equal(form.stockQuantity, "15");

  form.name = "Renamed Serum";

  assert.equal(
    getProductSlug(form),
    "original-serum"
  );
});

test("Valid product passes publishing preflight", () => {
  assert.deepEqual(
    validateProductPublishing(
      publishingForm(),
      publishingContext()
    ),
    {}
  );
});

for (const [field, value] of [
  ["description", ""],
  ["netQuantity", ""],
  ["gstRate", ""],
  ["sellingPrice", "0"]
]) {
  test(`Publishing requires valid ${field}`, () => {
    const errors = validateProductPublishing(
      publishingForm({ [field]: value }),
      publishingContext()
    );

    assert.ok(errors[field]);
  });
}

test("Publishing accepts zero stock and explicit zero GST", () => {
  assert.deepEqual(
    validateProductPublishing(
      publishingForm({
        stockQuantity: "0",
        gstRate: "0"
      }),
      publishingContext()
    ),
    {}
  );
});

for (const images of [
  [],
  [{ isPrimary: false }],
  [{ isPrimary: true }, { isPrimary: true }],
  Array.from({ length: 11 }, (_, index) => ({
    isPrimary: index === 0
  }))
]) {
  test(`Reject invalid publishing image set of ${images.length}`, () => {
    const errors = validateProductPublishing(
      publishingForm(),
      publishingContext({ images })
    );

    assert.ok(errors.images);
  });
}

test("Inactive category blocks publishing", () => {
  const errors = validateProductPublishing(
    publishingForm(),
    publishingContext({
      category: {
        _id: categoryId,
        isActive: false
      }
    })
  );

  assert.ok(errors.categoryId);
});

test("Inactive parent blocks publishing", () => {
  const errors = validateProductPublishing(
    publishingForm(),
    publishingContext({
      category: {
        _id: categoryId,
        isActive: true,
        parentId
      },
      parentCategory: {
        _id: parentId,
        isActive: false
      }
    })
  );

  assert.ok(errors.categoryId);
});

test("Active parent permits publishing", () => {
  assert.deepEqual(
    validateProductPublishing(
      publishingForm(),
      publishingContext({
        category: {
          _id: categoryId,
          isActive: true,
          parentId
        },
        parentCategory: {
          _id: parentId,
          isActive: true
        }
      })
    ),
    {}
  );
});
