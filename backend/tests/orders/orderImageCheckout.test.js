const test = require("node:test");
const assert = require("node:assert/strict");

const {
  fingerprint
} = require("../../src/services/checkoutService");

const {
  createOrderImageSnapshot
} = require("../../src/services/orderImageSnapshot");

const Hold = require("../../src/models/CheckoutReservation");
const Order = require("../../src/models/Order");

const productId = "507f1f77bcf86cd799439011";
const imageId = "507f1f77bcf86cd799439012";

const key =
  "products/" + productId + "/" + imageId + ".webp";

function fixture() {
  return {
    currency: "INR",
    revision: 1,
    subtotal: 49900,
    items: [{
      productId,
      variantId: null,
      quantity: 1,
      unitPrice: 49900,
      mrp: 59900,
      lineTotal: 49900,
      available: true
    }]
  };
}

function snapshot() {
  return createOrderImageSnapshot({
    _id: productId,
    status: "published",
    images: [{
      _id: imageId,
      key,
      altText: "Test product",
      isPrimary: true
    }]
  });
}

test("Image metadata does not change checkout fingerprint", () => {
  const cart = fixture();
  const original = fingerprint(cart, 1);

  cart.items[0].imageSnapshot = snapshot();

  cart.items[0].image = {
    url: "https://example.com/temporary-image.webp"
  };

  assert.equal(fingerprint(cart, 1), original);
});

test("Changing image reference does not change fingerprint", () => {
  const cart = fixture();

  cart.items[0].imageSnapshot = snapshot();

  const original = fingerprint(cart, 1);

  cart.items[0].imageSnapshot = {
    key: "products/" + productId +
      "/507f1f77bcf86cd799439013.webp",
    altText: "Updated image"
  };

  assert.equal(fingerprint(cart, 1), original);
});

test("Price changes still invalidate checkout fingerprint", () => {
  const cart = fixture();
  const original = fingerprint(cart, 1);

  cart.items[0].unitPrice = 59900;

  assert.notEqual(fingerprint(cart, 1), original);
});

test("Shipping revision changes still invalidate fingerprint", () => {
  const cart = fixture();

  assert.notEqual(
    fingerprint(cart, 1),
    fingerprint(cart, 2)
  );
});

test("Reservation mapping excludes temporary image URL", () => {
  const cart = fixture();

  cart.items[0].imageSnapshot = snapshot();

  cart.items[0].image = {
    url: "https://example.com/temporary.webp"
  };

  const items = cart.items.map(
    ({ image, ...item }) => item
  );

  assert.equal(items[0].image, undefined);
  assert.equal(items[0].imageSnapshot.key, key);
  assert.equal(items[0].unitPrice, 49900);
});

test("Reservation model preserves image snapshot", () => {
  const cart = fixture();

  cart.items[0].imageSnapshot = snapshot();

  const hold = new Hold({
    snapshot: {
      items: cart.items
    }
  });

  const stored = hold.toObject().snapshot.items[0];

  assert.deepEqual(stored.imageSnapshot, snapshot());
});

test("Order model preserves reservation image snapshot", () => {
  const cart = fixture();

  cart.items[0].imageSnapshot = snapshot();

  const hold = new Hold({
    snapshot: {
      items: cart.items
    }
  });

  const order = new Order({
    items: hold.snapshot.items
  });

  const item = order.toObject().items[0];

  assert.deepEqual(item.imageSnapshot, snapshot());
  assert.equal(item.unitPrice, 49900);
  assert.equal(item.lineTotal, 49900);
  assert.equal(item.image, undefined);
});
