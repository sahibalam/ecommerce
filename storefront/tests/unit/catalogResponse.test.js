import { test } from "node:test";
import assert from "node:assert/strict";

import {
  validateCatalogItem,
  validateProduct,
  validateProductDetail,
  unwrapResponse,
  unwrapList
} from "../../src/utils/catalogResponse.js";

const id = "aaaaaaaaaaaaaaaaaaaaaaaa";

function product(overrides = {}) {
  return {
    id,
    name: "Vitamin C Serum",
    slug: "vitamin-c-serum",
    productType: "simple",
    currency: "INR",
    inStock: true,
    price: {
      min: 49900,
      max: 49900,
      minMrp: 69900,
      maxMrp: 69900
    },
    images: [],
    variants: [],
    ...overrides
  };
}

function response(data) {
  return {
    data: {
      success: true,
      data
    }
  };
}

function listing(overrides = {}) {
  return {
    items: [product()],
    pagination: {
      page: 1,
      limit: 20,
      total: 1,
      totalPages: 1
    },
    ...overrides
  };
}

test("Valid catalog item", () => {
  assert.equal(validateCatalogItem(product()).id, id);
});

test("Valid simple product", () => {
  assert.equal(validateProduct(product()).price.min, 49900);
});

test("Valid simple product detail", () => {
  assert.equal(
    validateProductDetail(product()).variants.length,
    0
  );
});

test("Valid variable product detail", () => {
  const item = product({
    productType: "variable",
    variants: [{
      id,
      options: [{ name: "Size", value: "15 ml" }],
      sellingPrice: 49900,
      mrp: 69900,
      inStock: true
    }]
  });

  assert.equal(
    validateProductDetail(item).variants.length,
    1
  );
});

for (const overrides of [
  { id: "invalid" },
  { name: "" },
  { slug: "../admin" },
  { productType: "unknown" },
  { currency: "USD" },
  { inStock: "true" },
  { price: null },
  { price: { min: -1 } },
  {
    price: {
      min: 50000,
      max: 10000,
      minMrp: 60000,
      maxMrp: 70000
    }
  }
]) {
  test(`Reject invalid product ${JSON.stringify(overrides)}`, () => {
    assert.throws(() => validateProduct(product(overrides)));
  });
}

test("Variable product requires variants", () => {
  assert.throws(() => validateProductDetail(product({
    productType: "variable"
  })));
});

test("Simple product cannot have variants", () => {
  assert.throws(() => validateProductDetail(product({
    variants: [{
      id,
      options: [],
      sellingPrice: 49900,
      mrp: 69900,
      inStock: true
    }]
  })));
});

test("Invalid detail image array rejected", () => {
  assert.throws(() => validateProductDetail(product({
    images: null
  })));
});

test("Valid response envelope", () => {
  assert.deepEqual(
    unwrapResponse(response({ item: product() })),
    { item: product() }
  );
});

test("Invalid response envelope rejected", () => {
  assert.throws(() => unwrapResponse({
    data: { success: false }
  }));
});

test("Valid product listing", () => {
  const result = unwrapList(
    response(listing()),
    validateProduct
  );

  assert.equal(result.items.length, 1);
  assert.equal(result.pagination.total, 1);
});

test("Empty product listing accepted", () => {
  const result = unwrapList(
    response({
      items: [],
      pagination: {
        page: 1,
        limit: 20,
        total: 0,
        totalPages: 0
      }
    }),
    validateProduct
  );

  assert.equal(result.items.length, 0);
});

test("Invalid pagination rejected", () => {
  assert.throws(() => unwrapList(
    response(listing({
      pagination: {
        page: 1,
        limit: 20,
        total: 50,
        totalPages: 1
      }
    })),
    validateProduct
  ));
});

test("Invalid list items rejected", () => {
  assert.throws(() => unwrapList(
    response(listing({ items: null })),
    validateProduct
  ));
});
