import test from "node:test";
import assert from "node:assert/strict";

import {
  generateSlug,
  getParentId,
  createCatalogForm,
  validateCatalogForm,
  buildCatalogPayload,
  getCatalogError
} from "../src/utils/catalogUtils.js";

test("Slug generation", () => {
  assert.equal(
    generateSlug("Vitamin C Face Serum"),
    "vitamin-c-face-serum"
  );
});

test("Slug normalizes accents", () => {
  assert.equal(generateSlug("Crème Care"), "creme-care");
});

test("New form defaults", () => {
  const form = createCatalogForm();

  assert.equal(form.isActive, true);
  assert.equal(form.isFeatured, false);
  assert.equal(form.displayOrder, "0");
});

test("Populated parent ID extracted", () => {
  assert.equal(
    getParentId({ parentId: { _id: "parent123" } }),
    "parent123"
  );
});

test("Unpopulated parent ID extracted", () => {
  assert.equal(
    getParentId({ parentId: "parent123" }),
    "parent123"
  );
});

test("Root category has empty parent selection", () => {
  assert.equal(getParentId({ parentId: null }), "");
});

test("Valid category form accepted", () => {
  const form = createCatalogForm({ name: "Skincare" });

  assert.equal(validateCatalogForm(form, false), "");
});

test("Empty name rejected", () => {
  assert.ok(validateCatalogForm(createCatalogForm(), false));
});

test("Invalid custom slug rejected", () => {
  const form = createCatalogForm({
    name: "Skincare",
    slug: "skin care!"
  });

  assert.ok(validateCatalogForm(form, true));
});

test("Negative display order rejected", () => {
  const form = createCatalogForm({
    name: "Skincare",
    displayOrder: -1
  });

  assert.ok(validateCatalogForm(form, false));
});

test("Fractional display order rejected", () => {
  const form = createCatalogForm({
    name: "Skincare",
    displayOrder: 1.5
  });

  assert.ok(validateCatalogForm(form, false));
});

test("Empty display order rejected", () => {
  const form = createCatalogForm({
    name: "Skincare",
    displayOrder: ""
  });

  assert.ok(validateCatalogForm(form, false));
});

test("SEO title limit enforced", () => {
  const form = createCatalogForm({
    name: "Skincare",
    seoTitle: "x".repeat(71)
  });

  assert.ok(validateCatalogForm(form, false));
});

test("SEO description limit enforced", () => {
  const form = createCatalogForm({
    name: "Skincare",
    seoDescription: "x".repeat(161)
  });

  assert.ok(validateCatalogForm(form, false));
});

test("Automatic slug omitted from create payload", () => {
  const payload = buildCatalogPayload(
    "categories",
    createCatalogForm({ name: "Skincare" }),
    false
  );

  assert.equal(Object.hasOwn(payload, "slug"), false);
  assert.equal(payload.parentId, null);
});

test("Category payload excludes collection fields", () => {
  const payload = buildCatalogPayload(
    "categories",
    createCatalogForm({ name: "Skincare" }),
    false
  );

  assert.equal(Object.hasOwn(payload, "isFeatured"), false);
});

test("Collection payload excludes parent field", () => {
  const payload = buildCatalogPayload(
    "collections",
    createCatalogForm({
      name: "Best Sellers",
      isFeatured: true
    }),
    false
  );

  assert.equal(Object.hasOwn(payload, "parentId"), false);
  assert.equal(payload.isFeatured, true);
});

test("Existing slug preserved on name change", () => {
  const payload = buildCatalogPayload(
    "categories",
    createCatalogForm({
      name: "New Category Name",
      slug: "original-category"
    }),
    true
  );

  assert.equal(payload.slug, "original-category");
});

test("Unverified image metadata excluded", () => {
  const payload = buildCatalogPayload(
    "categories",
    createCatalogForm({
      name: "Skincare",
      image: { key: "test.webp" }
    }),
    false
  );

  assert.equal(Object.hasOwn(payload, "image"), false);
});

test("Duplicate slug error mapped", () => {
  assert.equal(
    getCatalogError({
      response: {
        status: 409,
        data: { code: "CATALOG_SLUG_EXISTS" }
      }
    }),
    "This URL slug is already in use."
  );
});

test("Network error does not claim operation failed", () => {
  assert.match(
    getCatalogError(new Error("Network error")),
    /could not be confirmed/
  );
});
