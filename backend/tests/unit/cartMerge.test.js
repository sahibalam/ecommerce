const test = require("node:test");
const assert = require("node:assert/strict");

const {
  mergeItems,
  fingerprintItems
} = require("../../src/services/customerCartService");

const {
  mergeInput
} = require("../../src/validators/cartValidation");

const { randomUUID } = require("node:crypto");

const productId = "aaaaaaaaaaaaaaaaaaaaaaaa";
const customerId = "bbbbbbbbbbbbbbbbbbbbbbbb";

const item = quantity => ({
  productId,
  variantId: null,
  quantity
});

test("Guest and saved quantities combine", () => {
  assert.equal(
    mergeItems([item(2)], [item(3)])[0].quantity,
    5
  );
});

test("Merge preserves maximum quantity", () => {
  assert.equal(
    mergeItems([item(8)], [item(5)])[0].quantity,
    10
  );
});

test("Merge does not mutate input", () => {
  const saved = [item(2)];

  mergeItems(saved, [item(3)]);

  assert.equal(saved[0].quantity, 2);
});

test("Different payload has different fingerprint", () => {
  assert.notEqual(
    fingerprintItems([item(2)]),
    fingerprintItems([item(3)])
  );
});

test("Merge requires valid UUID", () => {
  assert.equal(mergeInput.safeParse({
    customerId,
    mergeId: "invalid",
    items: [item(1)]
  }).success, false);
});

test("Valid merge request accepted", () => {
  assert.equal(mergeInput.safeParse({
    customerId,
    mergeId: randomUUID(),
    items: [item(1)]
  }).success, true);
});

test("Client cannot inject pricing", () => {
  assert.equal(mergeInput.safeParse({
    customerId,
    mergeId: randomUUID(),
    items: [{
      ...item(1),
      unitPrice: 1
    }]
  }).success, false);
});
