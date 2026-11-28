import test from "node:test";
import assert from "node:assert/strict";

import {
  loadCatalogOptions,
  orderCategories
} from "../../src/utils/shopCatalog.js";

test("Loads every catalog page", async () => {
  const calls = [];

  const items = await loadCatalogOptions(async params => {
    calls.push(params.page);
    return {
      items: [{ id: String(params.page) }],
      pagination: { totalPages: 3 }
    };
  });

  assert.deepEqual(calls, [1, 2, 3]);
  assert.equal(items.length, 3);
});

test("Deduplicates catalog entries", async () => {
  const items = await loadCatalogOptions(async () => ({
    items: [{ id: "same" }],
    pagination: { totalPages: 2 }
  }));

  assert.equal(items.length, 1);
});

test("Empty catalog", async () => {
  assert.deepEqual(await loadCatalogOptions(async () => ({
    items: [],
    pagination: { totalPages: 0 }
  })), []);
});

test("Aborted catalog request stops", async () => {
  const controller = new AbortController();
  controller.abort();

  await assert.rejects(loadCatalogOptions(
    async () => { throw new Error("Unexpected call"); },
    controller.signal
  ), /cancelled/);
});

test("Catalog errors propagate", async () => {
  await assert.rejects(loadCatalogOptions(async () => {
    throw new Error("Network failure");
  }), /Network failure/);
});

test("Parent categories precede children", () => {
  const ordered = orderCategories([
    { id: "child", parentId: "root" },
    { id: "root", parentId: null }
  ]);

  assert.deepEqual(ordered.map(item => item.id), ["root", "child"]);
  assert.equal(ordered[1].depth, 1);
});

test("Orphan category remains selectable", () => {
  assert.equal(orderCategories([
    { id: "child", parentId: "missing" }
  ]).length, 1);
});
