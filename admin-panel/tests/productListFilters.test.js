import test from "node:test";
import assert from "node:assert/strict";

import {
  PRODUCT_SORT_OPTIONS,
  buildAdvancedProductQuery,
  parseProductSort,
  getInventoryStatus,
  hasProductFilters
} from "../src/utils/productListFilters.js";

const id = "507f1f77bcf86cd799439011";

test("Default product query", () => {
  assert.deepEqual(buildAdvancedProductQuery(), {
    search: "",
    status: "all",
    page: 1,
    limit: 20,
    sortBy: "createdAt",
    sortOrder: "desc"
  });
});

test("Category filter", () => {
  assert.equal(
    buildAdvancedProductQuery({ categoryId: id }).categoryId,
    id
  );
});

test("Collection filter", () => {
  assert.equal(
    buildAdvancedProductQuery({ collectionId: id }).collectionId,
    id
  );
});

test("Normalize uppercase object ID", () => {
  assert.equal(
    buildAdvancedProductQuery({
      categoryId: id.toUpperCase()
    }).categoryId,
    id
  );
});

test("Reject invalid category", () => {
  assert.throws(() =>
    buildAdvancedProductQuery({ categoryId: "invalid" })
  );
});

test("Reject invalid collection", () => {
  assert.throws(() =>
    buildAdvancedProductQuery({ collectionId: "invalid" })
  );
});

test("Omit empty category and collection filters", () => {
  const query = buildAdvancedProductQuery({
    categoryId: "",
    collectionId: ""
  });

  assert.ok(!("categoryId" in query));
  assert.ok(!("collectionId" in query));
});

test("Featured products filter", () => {
  assert.equal(
    buildAdvancedProductQuery({
      featured: "true"
    }).featured,
    "true"
  );
});

test("Non-featured products filter", () => {
  assert.equal(
    buildAdvancedProductQuery({
      featured: "false"
    }).featured,
    "false"
  );
});

test("Reject invalid featured value", () => {
  assert.throws(() =>
    buildAdvancedProductQuery({ featured: true })
  );
});

test("Omit empty featured filter", () => {
  assert.ok(
    !("featured" in buildAdvancedProductQuery({
      featured: ""
    }))
  );
});

for (const option of PRODUCT_SORT_OPTIONS) {
  test(`Accept sorting ${option.value}`, () => {
    const sort = parseProductSort(option.value);
    const query = buildAdvancedProductQuery(sort);

    assert.equal(query.sortBy, sort.sortBy);
    assert.equal(query.sortOrder, sort.sortOrder);
  });
}

test("Reject unsupported sorting field", () => {
  assert.throws(() =>
    buildAdvancedProductQuery({ sortBy: "password" })
  );
});

test("Reject unsupported sorting direction", () => {
  assert.throws(() =>
    buildAdvancedProductQuery({ sortOrder: "invalid" })
  );
});

test("Reject malformed sort selection", () => {
  assert.throws(() => parseProductSort("invalid"));
});

test("Combine multiple filters", () => {
  const query = buildAdvancedProductQuery({
    search: " serum ",
    status: "published",
    categoryId: id,
    collectionId: id,
    featured: "true",
    sortBy: "sellingPrice",
    sortOrder: "asc",
    page: 2
  });

  assert.equal(query.search, "serum");
  assert.equal(query.status, "published");
  assert.equal(query.categoryId, id);
  assert.equal(query.collectionId, id);
  assert.equal(query.featured, "true");
  assert.equal(query.sortBy, "sellingPrice");
  assert.equal(query.sortOrder, "asc");
  assert.equal(query.page, 2);
});

test("Preserve filters during pagination", () => {
  const previous = buildAdvancedProductQuery({
    categoryId: id,
    featured: "false",
    sortBy: "name",
    sortOrder: "asc"
  });

  const next = buildAdvancedProductQuery({
    ...previous,
    page: 3
  });

  assert.equal(next.categoryId, id);
  assert.equal(next.featured, "false");
  assert.equal(next.sortBy, "name");
  assert.equal(next.page, 3);
});

test("Clear selected category", () => {
  const query = buildAdvancedProductQuery({
    ...buildAdvancedProductQuery({ categoryId: id }),
    categoryId: ""
  });

  assert.ok(!("categoryId" in query));
});

test("Reject invalid page", () => {
  assert.throws(() =>
    buildAdvancedProductQuery({ page: 0 })
  );
});

test("Reject invalid status", () => {
  assert.throws(() =>
    buildAdvancedProductQuery({ status: "invalid" })
  );
});

function inventory(stockQuantity, lowStockThreshold = 5) {
  return getInventoryStatus({
    trackInventory: true,
    stockQuantity,
    lowStockThreshold
  });
}

test("Inventory not tracked", () => {
  assert.equal(
    getInventoryStatus({ trackInventory: false }).type,
    "untracked"
  );
});

test("Zero stock", () => {
  assert.equal(inventory(0).type, "out");
});

test("Low stock", () => {
  assert.equal(inventory(3).type, "low");
});

test("Stock equals threshold", () => {
  assert.equal(inventory(5).type, "low");
});

test("Stock above threshold", () => {
  assert.equal(inventory(6).type, "available");
});

test("Zero threshold with positive stock", () => {
  assert.equal(inventory(1, 0).type, "available");
});

test("Zero threshold with zero stock", () => {
  assert.equal(inventory(0, 0).type, "out");
});

test("Invalid negative inventory", () => {
  assert.equal(inventory(-1).type, "unknown");
});

test("Invalid fractional inventory", () => {
  assert.equal(inventory(1.5).type, "unknown");
});

test("Invalid threshold", () => {
  assert.equal(inventory(10, -1).type, "unknown");
});

test("Missing inventory data", () => {
  assert.equal(getInventoryStatus({}).type, "unknown");
});

test("Missing product", () => {
  assert.equal(getInventoryStatus(null).type, "unknown");
});

test("Backorders do not change physical stock status", () => {
  assert.equal(
    getInventoryStatus({
      trackInventory: true,
      stockQuantity: 0,
      lowStockThreshold: 5,
      allowBackorders: true
    }).type,
    "out"
  );
});

test("Default query has no active filters", () => {
  assert.equal(
    hasProductFilters(buildAdvancedProductQuery()),
    false
  );
});

test("Detect search filter", () => {
  assert.equal(
    hasProductFilters(
      buildAdvancedProductQuery({ search: "serum" })
    ),
    true
  );
});

test("Detect category filter", () => {
  assert.equal(
    hasProductFilters(
      buildAdvancedProductQuery({ categoryId: id })
    ),
    true
  );
});

test("Detect non-featured filter", () => {
  assert.equal(
    hasProductFilters(
      buildAdvancedProductQuery({ featured: "false" })
    ),
    true
  );
});

test("Detect custom sorting", () => {
  assert.equal(
    hasProductFilters(
      buildAdvancedProductQuery({
        sortBy: "name",
        sortOrder: "asc"
      })
    ),
    true
  );
});

test("Reset restores default query", () => {
  assert.deepEqual(
    buildAdvancedProductQuery(),
    buildProductListQueryFixture()
  );
});

function buildProductListQueryFixture() {
  return {
    search: "",
    status: "all",
    page: 1,
    limit: 20,
    sortBy: "createdAt",
    sortOrder: "desc"
  };
}
