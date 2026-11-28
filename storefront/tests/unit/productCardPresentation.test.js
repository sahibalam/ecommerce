import { test } from "node:test";
import assert from "node:assert/strict";

import {
  getProductDiscount,
  getProductBadges
} from "../../src/utils/productCardPresentation.js";

function product(overrides = {}) {
  return {
    productType: "simple",
    inStock: true,
    price: {
      min: 49900,
      max: 49900,
      minMrp: 69900,
      maxMrp: 69900
    },
    ...overrides
  };
}

test("Correct MRP and savings", () => {
  assert.deepEqual(
    getProductDiscount(product()),
    {
      mrp: 69900,
      savings: 20000,
      percentage: 28
    }
  );
});

test("Discount percentage never rounded upward", () => {
  const result = getProductDiscount(product());

  assert.ok(
    result.percentage <= (20000 / 69900) * 100
  );
});

test("Variable product does not show misleading discount", () => {
  assert.equal(
    getProductDiscount(product({
      productType: "variable"
    })),
    null
  );
});

test("Missing price rejected", () => {
  assert.equal(
    getProductDiscount(product({ price: null })),
    null
  );
});

for (const [name, price] of [
  ["Equal selling price and MRP", {
    min: 49900, max: 49900,
    minMrp: 49900, maxMrp: 49900
  }],
  ["Selling price above MRP", {
    min: 70000, max: 70000,
    minMrp: 69900, maxMrp: 69900
  }],
  ["Negative selling price", {
    min: -100, max: -100,
    minMrp: 69900, maxMrp: 69900
  }],
  ["Zero selling price", {
    min: 0, max: 0,
    minMrp: 69900, maxMrp: 69900
  }],
  ["Fractional paise", {
    min: 49900.5, max: 49900.5,
    minMrp: 69900, maxMrp: 69900
  }],
  ["String price", {
    min: "49900", max: "49900",
    minMrp: 69900, maxMrp: 69900
  }],
  ["Inconsistent simple price range", {
    min: 49900, max: 59900,
    minMrp: 69900, maxMrp: 69900
  }],
  ["Inconsistent simple MRP range", {
    min: 49900, max: 49900,
    minMrp: 69900, maxMrp: 79900
  }]
]) {
  test(name, () => {
    assert.equal(
      getProductDiscount(product({ price })),
      null
    );
  });
}

test("No invented badges", () => {
  assert.deepEqual(getProductBadges(product()), []);
});

test("Featured badge", () => {
  assert.deepEqual(
    getProductBadges(product({ isFeatured: true })),
    [{ label: "Featured", type: "featured" }]
  );
});

test("Best seller badge", () => {
  assert.deepEqual(
    getProductBadges(product({ isBestSeller: true })),
    [{ label: "Best seller", type: "best-seller" }]
  );
});

test("New arrival badge", () => {
  assert.deepEqual(
    getProductBadges(product({ isNewArrival: true })),
    [{ label: "New arrival", type: "new-arrival" }]
  );
});

test("Sold out badge", () => {
  assert.deepEqual(
    getProductBadges(product({ inStock: false })),
    [{ label: "Sold out", type: "sold-out" }]
  );
});

test("Avoid redundant featured badge", () => {
  const badges = getProductBadges(product({
    isFeatured: true,
    isBestSeller: true,
    isNewArrival: true
  }));

  assert.deepEqual(
    badges.map(item => item.type),
    ["best-seller", "new-arrival"]
  );
});

test("Sold out status receives priority", () => {
  const badges = getProductBadges(product({
    inStock: false,
    isBestSeller: true
  }));

  assert.equal(badges[0].type, "sold-out");
});

test("Nonboolean flags do not create badges", () => {
  assert.deepEqual(
    getProductBadges(product({
      isFeatured: "true",
      isBestSeller: 1,
      isNewArrival: "true"
    })),
    []
  );
});
