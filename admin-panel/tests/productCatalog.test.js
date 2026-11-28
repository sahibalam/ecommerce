import test from "node:test";
import assert from "node:assert/strict";

import {
  getReferenceId,
  loadAllCatalogItems,
  buildCategoryOptions,
  toggleCollection
} from "../src/utils/productCatalog.js";

test("Read populated reference ID", () => {
  assert.equal(getReferenceId({ _id: "abc" }), "abc");
  assert.equal(getReferenceId("abc"), "abc");
  assert.equal(getReferenceId(null), "");
});

test("Load all catalog pages", async () => {
  const pages = [];

  const items = await loadAllCatalogItems(
    async (type, params) => {
      assert.equal(type, "categories");
      pages.push(params.page);

      return {
        items: [{ _id: String(params.page) }],
        pagination: { totalPages: 3 }
      };
    },
    "categories"
  );

  assert.deepEqual(pages, [1, 2, 3]);
  assert.equal(items.length, 3);
});

test("Empty catalog supported", async () => {
  const items = await loadAllCatalogItems(
    async () => ({
      items: [],
      pagination: { totalPages: 0 }
    }),
    "collections"
  );

  assert.deepEqual(items, []);
});

test("Reject duplicate catalog records", async () => {
  await assert.rejects(
    loadAllCatalogItems(
      async () => ({
        items: [{ _id: "same" }],
        pagination: { totalPages: 2 }
      }),
      "categories"
    ),
    /Catalog changed/
  );
});

test("Reject invalid catalog response", async () => {
  await assert.rejects(
    loadAllCatalogItems(
      async () => ({}),
      "categories"
    ),
    /Invalid catalog/
  );
});

test("Respect cancellation", async () => {
  const controller = new AbortController();
  controller.abort();

  await assert.rejects(
    loadAllCatalogItems(
      async () => {
        throw new Error("Should not execute");
      },
      "categories",
      controller.signal
    ),
    { name: "AbortError" }
  );
});

test("Build hierarchical category labels", () => {
  const options = buildCategoryOptions([
    {
      _id: "parent",
      name: "Skincare",
      isActive: true
    },
    {
      _id: "child",
      name: "Face Serum",
      parentId: { _id: "parent" },
      isActive: true
    }
  ]);

  assert.equal(
    options.find(item => item.value === "child").label,
    "Skincare / Face Serum"
  );
});

test("Inactive parent makes child inactive", () => {
  const options = buildCategoryOptions([
    {
      _id: "parent",
      name: "Skincare",
      isActive: false
    },
    {
      _id: "child",
      name: "Serum",
      parentId: "parent",
      isActive: true
    }
  ]);

  assert.equal(
    options.find(item => item.value === "child").active,
    false
  );
});

test("Missing parent is not treated as active", () => {
  const options = buildCategoryOptions([
    {
      _id: "child",
      name: "Serum",
      parentId: "missing",
      isActive: true
    }
  ]);

  assert.equal(options[0].active, false);
});

test("Add collection", () => {
  assert.deepEqual(
    toggleCollection(["a"], "b", true),
    ["a", "b"]
  );
});

test("Prevent duplicate collection", () => {
  assert.deepEqual(
    toggleCollection(["a"], "a", true),
    ["a"]
  );
});

test("Remove collection", () => {
  assert.deepEqual(
    toggleCollection(["a", "b"], "a", false),
    ["b"]
  );
});

test("Enforce maximum 50 collections", () => {
  const ids = Array.from(
    { length: 50 },
    (_, index) => String(index)
  );

  assert.throws(
    () => toggleCollection(ids, "extra", true),
    /maximum of 50/
  );
});
