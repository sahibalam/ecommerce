const test = require("node:test");
const assert = require("node:assert/strict");

const {
  cartInput,
  updateInput
} = require("../../src/validators/cartValidation");

const item = {
  productId: "aaaaaaaaaaaaaaaaaaaaaaaa",
  variantId: null,
  quantity: 2
};

test("Accept empty cart", () => {
  assert.ok(cartInput.safeParse({ items: [] }).success);
});

test("Accept valid cart item", () => {
  assert.ok(cartInput.safeParse({ items: [item] }).success);
});

for (const quantity of [0, -1, 11, 1.5, "2"]) {
  test("Reject invalid quantity: " + quantity, () => {
    assert.equal(cartInput.safeParse({
      items: [{ ...item, quantity }]
    }).success, false);
  });
}

test("Reject duplicate items", () => {
  assert.equal(cartInput.safeParse({
    items: [item, item]
  }).success, false);
});

test("Reject client-supplied price", () => {
  assert.equal(cartInput.safeParse({
    items: [{ ...item, unitPrice: 1 }]
  }).success, false);
});

test("Reject invalid product ID", () => {
  assert.equal(cartInput.safeParse({
    items: [{ ...item, productId: "invalid" }]
  }).success, false);
});

test("Reject more than 50 distinct items", () => {
  const items = Array.from({ length: 51 }, (_, i) => ({
    ...item,
    productId: i.toString(16).padStart(24, "0")
  }));

  assert.equal(cartInput.safeParse({ items }).success, false);
});

test("Require revision for registered cart updates", () => {
  assert.equal(updateInput.safeParse({
    items: [item]
  }).success, false);
});

test("Accept valid cart revision", () => {
  assert.ok(updateInput.safeParse({
    items: [item],
    revision: 0
  }).success);
});

test("Reject customer ownership injection", () => {
  assert.equal(updateInput.safeParse({
    items: [item],
    revision: 0,
    customerId: item.productId
  }).success, false);
});
