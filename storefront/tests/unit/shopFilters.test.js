import test from "node:test";
import assert from "node:assert/strict";

import {
  readShopFilters,
  buildProductQuery,
  buildShopParams,
  rupeesToPaise,
  validSlug,
  getActiveFilters,
  removeShopFilter
} from "../../src/utils/shopFilters.js";

const read = (query = "", type, slug) =>
  readShopFilters(new URLSearchParams(query), type, slug);

test("Default product query", () => {
  assert.deepEqual(buildProductQuery(read()), {
    page: 1, limit: 20, sort: "newest"
  });
});

test("Category route takes priority", () => {
  assert.equal(read("category=hair-care", "category", "skincare").category, "skincare");
});

test("Collection route takes priority", () => {
  assert.equal(read("collection=summer", "collection", "best-sellers").collection, "best-sellers");
});

test("Search available on all product routes", () => {
  assert.equal(buildProductQuery(read("q=serum")).search, "serum");
});

test("Search trimmed and limited", () => {
  assert.equal(read("q=%20serum%20").search, "serum");
  assert.equal(read("q=" + "a".repeat(200)).search.length, 100);
});

test("Valid category and collection combination", () => {
  const query = buildProductQuery(read("category=skincare&collection=best-sellers"));
  assert.equal(query.category, "skincare");
  assert.equal(query.collection, "best-sellers");
});

test("Unsafe slug rejected", () => {
  assert.equal(validSlug("../admin"), false);
  assert.equal(read("category=../admin").category, "");
});

test("Short slug rejected", () => {
  assert.equal(validSlug("a"), false);
});

test("Unknown query parameters not forwarded", () => {
  assert.equal(buildProductQuery(read("admin=true")).admin, undefined);
});

test("All supported boolean filters", () => {
  const query = buildProductQuery(read(
    "inStock=true&featured=true&bestSeller=true&newArrival=true"
  ));
  for (const key of ["inStock", "featured", "bestSeller", "newArrival"]) {
    assert.equal(query[key], true);
  }
});

test("Invalid boolean values ignored", () => {
  assert.equal(buildProductQuery(read("inStock=yes")).inStock, undefined);
});

test("Correct rupee conversion", () => {
  assert.equal(rupeesToPaise("499.99"), 49999);
  assert.equal(rupeesToPaise("0.01"), 1);
  assert.equal(rupeesToPaise("499.1"), 49910);
});

test("Zero price preserved", () => {
  assert.equal(buildProductQuery(read("minPrice=0")).minPrice, 0);
});

test("Empty price omitted", () => {
  assert.equal(rupeesToPaise(""), undefined);
});

for (const value of ["-1", "1.234", "1e3", "NaN", "10000000.01", "abc"]) {
  test(`Invalid price rejected: ${value}`, () => {
    assert.throws(() => rupeesToPaise(value));
  });
}

test("Maximum supported price", () => {
  assert.equal(rupeesToPaise("10000000"), 1000000000);
});

test("Price range sent in paise", () => {
  const query = buildProductQuery(read("minPrice=299&maxPrice=749"));
  assert.equal(query.minPrice, 29900);
  assert.equal(query.maxPrice, 74900);
});

test("Invalid URL price ignored", () => {
  assert.equal(read("minPrice=invalid").minPrice, "");
});

test("Reversed URL range normalized", () => {
  const filters = read("minPrice=900&maxPrice=100");
  assert.equal(filters.minPrice, "");
  assert.equal(filters.maxPrice, "");
});

test("Reversed submitted range rejected", () => {
  assert.throws(() => buildProductQuery({
    ...read(), minPrice: "900", maxPrice: "100"
  }));
});

test("Supported sorting preserved", () => {
  for (const sort of ["newest", "price-asc", "price-desc", "name-asc", "name-desc"]) {
    assert.equal(read(`sort=${sort}`).sort, sort);
  }
});

test("Unknown sorting falls back to newest", () => {
  assert.equal(read("sort=invalid").sort, "newest");
});

test("Valid pagination", () => {
  assert.equal(read("page=1000").page, 1000);
});

for (const page of ["0", "-1", "1001", "1.5", "1e2", "abc"]) {
  test(`Invalid page normalized: ${page}`, () => {
    assert.equal(read(`page=${page}`).page, 1);
  });
}

test("URL round trip preserves filters", () => {
  const filters = read(
    "q=vitamin+c&category=skincare&collection=best-sellers&minPrice=0&maxPrice=999.99&sort=price-asc&page=3&inStock=true"
  );
  assert.deepEqual(read(buildShopParams(filters).toString()), filters);
});

test("Default URL stays clean", () => {
  assert.equal(buildShopParams(read()).toString(), "");
});

test("Active filter labels use catalog names", () => {
  const items = getActiveFilters(
    read("category=face-serum&inStock=true"),
    [{ slug: "face-serum", name: "Face Serum" }]
  );
  assert.equal(items[0].label, "Face Serum");
  assert.equal(items[1].label, "In stock only");
});

test("Removing a filter resets pagination", () => {
  const next = removeShopFilter(read("category=skincare&page=4"), "category");
  assert.equal(next.category, "");
  assert.equal(next.page, 1);
});

test("Removing boolean filter", () => {
  assert.equal(removeShopFilter(read("inStock=true"), "inStock").inStock, false);
});
