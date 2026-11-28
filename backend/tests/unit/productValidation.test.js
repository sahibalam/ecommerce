const test = require("node:test");
const assert = require("node:assert/strict");

const {
  productCreate,
  productUpdate,
  productQuery,
  emptyBody,
  generateSlug
} = require("../../src/validators/productValidation");

const id = "507f1f77bcf86cd799439011";

function fixture(overrides = {}) {
  return {
    name: "Vitamin C Serum",
    categoryId: id,
    sku: "vcs-30ml",
    mrp: 69900,
    sellingPrice: 49900,
    ...overrides
  };
}

test("Valid product input and SKU normalization", () => {
  const result = productCreate.parse(fixture());
  assert.equal(result.sku, "VCS-30ML");
});

test("Slug generation", () => {
  assert.equal(
    generateSlug("  Vitamin C Sérum 30 ml "),
    "vitamin-c-serum-30-ml"
  );
});

test("Invalid generated slug rejected", () => {
  assert.throws(() => generateSlug("!!!"));
});

const invalid = [
  ["Unknown field", { unknown: true }],
  ["Client-controlled status", { status: "published" }],
  ["Client-controlled timestamp", { publishedAt: new Date() }],
  ["Client-controlled images", { images: [] }],
  ["Client-controlled ID", { _id: id }],
  ["Client-controlled version", { __v: 1 }],
  ["Null stock", { stockQuantity: null }],
  ["String stock", { stockQuantity: "10" }],
  ["Negative stock", { stockQuantity: -1 }],
  ["Fractional stock", { stockQuantity: 1.5 }],
  ["String price", { mrp: "69900" }],
  ["Null selling price", { sellingPrice: null }],
  ["Negative price", { sellingPrice: -1 }],
  ["Fractional price", { sellingPrice: 49900.5 }],
  ["Price above MRP", { sellingPrice: 70000 }],
  ["Invalid category", { categoryId: "bad" }],
  ["Invalid collection", { collectionIds: ["bad"] }],
  ["Duplicate collection", { collectionIds: [id, id] }],
  ["Duplicate normalized IDs", {
    collectionIds: [id, id.toUpperCase()]
  }],
  ["Null collections", { collectionIds: null }],
  ["Null name", { name: null }],
  ["Invalid currency", { currency: "USD" }],
  ["Invalid SKU", { sku: "bad sku" }],
  ["Invalid slug", { slug: "bad slug" }],
  ["Invalid GST rate", { gstRate: 101 }],
  ["Invalid GST precision", { gstRate: 18.123 }],
  ["String boolean", { trackInventory: "false" }],
  ["Duplicate skin types", { skinTypes: ["Dry", "dry"] }],
  ["Null skin type entry", { skinTypes: [null] }],
  ["Empty benefit", { benefits: [" "] }],
  ["Oversized description", {
    description: "a".repeat(20001)
  }],
  ["MongoDB operator injection", {
    categoryId: { $ne: null }
  }]
];

for (const [name, overrides] of invalid) {
  test(name + " rejected", () => {
    assert.equal(
      productCreate.safeParse(fixture(overrides)).success,
      false
    );
  });
}

test("Optional null cost price and GST accepted", () => {
  assert.equal(
    productCreate.safeParse(
      fixture({ costPrice: null, gstRate: null })
    ).success,
    true
  );
});

test("Valid partial update accepted", () => {
  assert.equal(
    productUpdate.safeParse({ stockQuantity: 25 }).success,
    true
  );
});

test("Empty update rejected", () => {
  assert.equal(productUpdate.safeParse({}).success, false);
});

test("Query defaults", () => {
  const result = productQuery.parse({});
  assert.equal(result.page, 1);
  assert.equal(result.limit, 20);
  assert.equal(result.status, "all");
  assert.equal(result.sortBy, "createdAt");
});

test("Query pagination and filters", () => {
  const result = productQuery.parse({
    page: "2",
    limit: "10",
    status: "draft",
    categoryId: id,
    collectionId: id,
    featured: "true",
    sortBy: "sellingPrice",
    sortOrder: "asc"
  });

  assert.equal(result.page, 2);
  assert.equal(result.limit, 10);
  assert.equal(result.categoryId, id);
});

for (const input of [
  { limit: "101" },
  { page: "0" },
  { page: "1.5" },
  { sortBy: "$where" },
  { status: "unknown" },
  { categoryId: { $ne: null } },
  { search: ["one", "two"] },
  { unknown: "true" }
]) {
  test("Invalid query rejected: " + JSON.stringify(input), () => {
    assert.equal(productQuery.safeParse(input).success, false);
  });
}

test("Status actions reject unexpected fields", () => {
  assert.equal(emptyBody.safeParse({}).success, true);
  assert.equal(
    emptyBody.safeParse({ status: "published" }).success,
    false
  );
});
