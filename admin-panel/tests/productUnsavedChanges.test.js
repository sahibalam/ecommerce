import test from "node:test";
import assert from "node:assert/strict";

import {
  createFormSnapshot,
  hasUnsavedChanges,
  shouldProtectNavigation,
  isSameNavigation,
  getNavigationWarning
} from "../src/utils/productUnsavedChanges.js";

const form = {
  name: "Face Serum",
  sku: "SERUM-001",
  slug: "face-serum",
  customSlug: true,
  sellingPrice: "499.00",
  gstRate: "0",
  stockQuantity: "10",
  trackInventory: true,
  collectionIds: ["a", "b"],
  benefits: ["Hydration", "Glow"],
  ingredients: ""
};

const snapshot = createFormSnapshot(form);

test("Unchanged form is clean", () => {
  assert.equal(hasUnsavedChanges(form, snapshot), false);
});

for (const [field, value] of [
  ["name", "New Serum"],
  ["sku", "SERUM-002"],
  ["slug", "new-serum"],
  ["sellingPrice", "599.00"],
  ["gstRate", ""],
  ["stockQuantity", "0"],
  ["trackInventory", false],
  ["collectionIds", ["a"]],
  ["benefits", ["Hydration"]],
  ["ingredients", "Vitamin C"]
]) {
  test(`Detect changed ${field}`, () => {
    assert.equal(
      hasUnsavedChanges(
        { ...form, [field]: value },
        snapshot
      ),
      true
    );
  });
}

test("Reverting a field clears dirty state", () => {
  const changed = { ...form, name: "Modified" };

  assert.equal(hasUnsavedChanges(changed, snapshot), true);

  changed.name = form.name;

  assert.equal(hasUnsavedChanges(changed, snapshot), false);
});

test("Object key order does not affect snapshot", () => {
  const reversed = Object.fromEntries(
    Object.entries(form).reverse()
  );

  assert.equal(
    createFormSnapshot(reversed),
    snapshot
  );
});

test("Collection selection order is ignored", () => {
  assert.equal(
    hasUnsavedChanges(
      { ...form, collectionIds: ["b", "a"] },
      snapshot
    ),
    false
  );
});

test("Benefit display order is preserved", () => {
  assert.equal(
    hasUnsavedChanges(
      { ...form, benefits: ["Glow", "Hydration"] },
      snapshot
    ),
    true
  );
});

test("Automatic slug ignores unused stored slug", () => {
  const automatic = {
    ...form,
    customSlug: false
  };

  assert.equal(
    hasUnsavedChanges(
      { ...automatic, slug: "unused" },
      createFormSnapshot(automatic)
    ),
    false
  );
});

test("Changing slug mode is detected", () => {
  assert.equal(
    hasUnsavedChanges(
      { ...form, customSlug: false },
      snapshot
    ),
    true
  );
});

test("Snapshot does not mutate original arrays", () => {
  const original = {
    ...form,
    collectionIds: ["b", "a"]
  };

  createFormSnapshot(original);

  assert.deepEqual(
    original.collectionIds,
    ["b", "a"]
  );
});

test("Snapshot remains independent of later mutations", () => {
  const original = {
    ...form,
    benefits: [...form.benefits]
  };

  const saved = createFormSnapshot(original);

  original.benefits.push("Soft skin");

  assert.equal(
    hasUnsavedChanges(original, saved),
    true
  );
});

test("Successful save establishes new baseline", () => {
  const saved = { ...form, name: "Updated Serum" };

  assert.equal(
    hasUnsavedChanges(
      saved,
      createFormSnapshot(saved)
    ),
    false
  );
});

test("Failed save retains original baseline", () => {
  const changed = { ...form, name: "Unsaved Serum" };

  assert.equal(
    hasUnsavedChanges(changed, snapshot),
    true
  );
});

test("Invalid form rejected", () => {
  for (const value of [null, [], "invalid"]) {
    assert.throws(() => createFormSnapshot(value));
  }
});

test("Clean idle editor allows navigation", () => {
  assert.equal(shouldProtectNavigation(), false);
});

test("Dirty editor requires protection", () => {
  assert.equal(
    shouldProtectNavigation({ dirty: true }),
    true
  );
});

test("Busy operation requires protection", () => {
  assert.equal(
    shouldProtectNavigation({ busy: true }),
    true
  );
});

test("Uncertain operation requires protection", () => {
  assert.equal(
    shouldProtectNavigation({ uncertain: true }),
    true
  );
});

const location = {
  pathname: "/products/new",
  search: "",
  hash: ""
};

test("Same location recognized", () => {
  assert.equal(
    isSameNavigation(location, { ...location }),
    true
  );
});

test("Different route recognized", () => {
  assert.equal(
    isSameNavigation(
      location,
      { ...location, pathname: "/orders" }
    ),
    false
  );
});

test("Different query recognized", () => {
  assert.equal(
    isSameNavigation(
      location,
      { ...location, search: "?page=2" }
    ),
    false
  );
});

test("Different hash recognized", () => {
  assert.equal(
    isSameNavigation(
      location,
      { ...location, hash: "#pricing" }
    ),
    false
  );
});

test("Dirty warning explains data loss", () => {
  assert.match(getNavigationWarning(), /unsaved/);
});

test("Busy warning takes priority", () => {
  assert.match(
    getNavigationWarning({
      busy: true,
      uncertain: true
    }),
    /in progress/
  );
});

test("Uncertain warning explains reconciliation", () => {
  assert.match(
    getNavigationWarning({ uncertain: true }),
    /reconciliation/
  );
});
