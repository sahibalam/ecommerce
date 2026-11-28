const test = require("node:test");
const assert = require("node:assert/strict");

const v = require(
  "../../src/validators/catalogValidation"
);

test("Slug generated from category name", () => {
  assert.equal(
    v.generateSlug("Vitamin C Face Serum"),
    "vitamin-c-face-serum"
  );
});

test("Slug generation normalizes accents", () => {
  assert.equal(
    v.generateSlug("Crème Care"),
    "creme-care"
  );
});

test("Invalid generated slug rejected", () => {
  assert.throws(
    () => v.generateSlug("!!!"),
    { code: "INVALID_GENERATED_SLUG" }
  );
});

test("Category creation validates input", () => {
  assert.equal(
    v.parse(v.categoryCreate, {
      name: "Skincare"
    }).name,
    "Skincare"
  );
});

test("Unknown fields rejected", () => {
  assert.throws(() =>
    v.parse(v.categoryCreate, {
      name: "Skincare",
      role: "owner"
    })
  );
});

test("Invalid parent ID rejected", () => {
  assert.throws(() =>
    v.parse(v.categoryCreate, {
      name: "Skincare",
      parentId: "invalid"
    })
  );
});

test("Boolean string rejected in request body", () => {
  assert.throws(() =>
    v.parse(v.categoryUpdate, {
      isActive: "false"
    })
  );
});

test("Empty update rejected", () => {
  assert.throws(() =>
    v.parse(v.categoryUpdate, {})
  );
});

test("Category cannot receive collection fields", () => {
  assert.throws(() =>
    v.parse(v.categoryCreate, {
      name: "Skincare",
      isFeatured: true
    })
  );
});

test("Collection cannot receive category fields", () => {
  assert.throws(() =>
    v.parse(v.collectionCreate, {
      name: "Best Sellers",
      parentId: null
    })
  );
});

test("Default pagination applied", () => {
  const result = v.parse(v.categoryQuery, {});

  assert.equal(result.page, 1);
  assert.equal(result.limit, 20);
  assert.equal(result.status, "all");
});

test("Oversized page limit rejected", () => {
  assert.throws(() =>
    v.parse(v.categoryQuery, { limit: "101" })
  );
});

test("Unsupported sorting rejected", () => {
  assert.throws(() =>
    v.parse(v.categoryQuery, {
      sortBy: "passwordHash"
    })
  );
});

test("MongoDB operator input rejected", () => {
  assert.throws(() =>
    v.parse(v.categoryCreate, {
      name: { $ne: null }
    })
  );
});

test("Collection featured filter accepted", () => {
  assert.equal(
    v.parse(v.collectionQuery, {
      featured: "true"
    }).featured,
    "true"
  );
});

test("Root category filter accepted", () => {
  assert.equal(
    v.parse(v.categoryQuery, {
      parentId: "root"
    }).parentId,
    "root"
  );
});

test("Image keys cannot be assigned before upload integration", () => {
  assert.throws(() =>
    v.parse(v.categoryCreate, {
      name: "Skincare",
      image: {
        key: "unverified-object.webp"
      }
    })
  );
});
