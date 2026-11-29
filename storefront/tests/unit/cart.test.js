import test from "node:test";
import assert from "node:assert/strict";

import {
  cartItems,
  addItem,
  mergeCarts,
  itemKey,
  readGuestCart,
  saveGuestCart,
  GUEST_CART_KEY
} from "../../src/utils/cart.js";

const item = {
  productId: "aaaaaaaaaaaaaaaaaaaaaaaa",
  variantId: null,
  quantity: 2
};

test("Add simple product", () => {
  assert.deepEqual(addItem([], item), [item]);
});

test("Add existing product increases quantity", () => {
  assert.equal(addItem([item], item)[0].quantity, 4);
});

test("Reject quantity greater than ten", () => {
  assert.throws(() =>
    addItem([{ ...item, quantity: 9 }], item)
  );
});

test("Different variants remain separate", () => {
  const a = {
    ...item,
    variantId: "bbbbbbbbbbbbbbbbbbbbbbbb"
  };

  const b = {
    ...item,
    variantId: "cccccccccccccccccccccccc"
  };

  assert.equal(addItem([a], b).length, 2);
  assert.notEqual(itemKey(a), itemKey(b));
});

test("Merge saved and guest quantities", () => {
  assert.equal(
    mergeCarts([item], [item])[0].quantity,
    4
  );
});

test("Merged quantities are capped at ten", () => {
  assert.equal(
    mergeCarts(
      [{ ...item, quantity: 9 }],
      [item]
    )[0].quantity,
    10
  );
});

test("Reject invalid quantities", () => {
  for (const quantity of [0, -1, 11, 1.5, "2"]) {
    assert.throws(() =>
      cartItems([{ ...item, quantity }])
    );
  }
});

test("Reject duplicate items", () => {
  assert.throws(() => cartItems([item, item]));
});

test("Discard client supplied price", () => {
  assert.deepEqual(
    cartItems([{ ...item, unitPrice: 1 }]),
    [item]
  );
});

test("Guest cart persistence", () => {
  const values = new Map();

  const storage = {
    getItem: key => values.get(key),
    setItem: (key, value) => values.set(key, value)
  };

  assert.deepEqual(readGuestCart(storage), []);

  saveGuestCart(storage, [item]);

  assert.ok(values.has(GUEST_CART_KEY));
  assert.deepEqual(readGuestCart(storage), [item]);

  saveGuestCart(storage, []);

  assert.deepEqual(readGuestCart(storage), []);
});

test("Reject corrupted stored cart", () => {
  assert.throws(() =>
    readGuestCart({ getItem: () => "invalid json" })
  );
});
