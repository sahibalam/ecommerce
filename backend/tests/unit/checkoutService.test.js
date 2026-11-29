const test = require("node:test");
const assert = require("node:assert/strict");

const {
  fingerprint,
  CHECKOUT_TTL_MS
} = require("../../src/services/checkoutService");

const {
  guestCheckoutSchema,
  customerCheckoutSchema,
  checkoutTokenSchema
} = require("../../src/validators/checkoutValidation");

const address = {
  label: "Home",
  recipientName: "Test Customer",
  phoneNumber: "+919876543210",
  alternatePhoneNumber: "",
  addressLine1: "Test Building",
  addressLine2: "Test Street",
  landmark: "",
  city: "Kolkata",
  state: "West Bengal",
  pincode: "700001",
  country: "India",
  isDefault: false
};

const productId = "aaaaaaaaaaaaaaaaaaaaaaaa";

const guest = {
  email: "checkout@example.invalid",
  address,
  items: [{
    productId,
    variantId: null,
    quantity: 1
  }]
};

test("Guest checkout accepted", () => {
  assert.equal(
    guestCheckoutSchema.safeParse(guest).success,
    true
  );
});

test("Empty cart rejected", () => {
  assert.equal(
    guestCheckoutSchema.safeParse({
      ...guest,
      items: []
    }).success,
    false
  );
});

test("Client payable amount rejected", () => {
  assert.equal(
    guestCheckoutSchema.safeParse({
      ...guest,
      totalPayable: 1
    }).success,
    false
  );
});

test("Client shipping charge rejected", () => {
  assert.equal(
    guestCheckoutSchema.safeParse({
      ...guest,
      shippingCharge: 0
    }).success,
    false
  );
});

test("Customer ID injection rejected", () => {
  assert.equal(
    guestCheckoutSchema.safeParse({
      ...guest,
      customerId: productId
    }).success,
    false
  );
});

test("Invalid delivery address rejected", () => {
  assert.equal(
    guestCheckoutSchema.safeParse({
      ...guest,
      address: {
        ...address,
        pincode: "123"
      }
    }).success,
    false
  );
});

test("Registered checkout with saved address", () => {
  assert.equal(
    customerCheckoutSchema.safeParse({
      email: guest.email,
      savedAddressId: productId,
      cartRevision: 1
    }).success,
    true
  );
});

test("Registered checkout requires cart revision", () => {
  assert.equal(
    customerCheckoutSchema.safeParse({
      email: guest.email,
      address
    }).success,
    false
  );
});

test("Two delivery address sources rejected", () => {
  assert.equal(
    customerCheckoutSchema.safeParse({
      email: guest.email,
      address,
      savedAddressId: productId,
      cartRevision: 1
    }).success,
    false
  );
});

test("Checkout token requires 256-bit hex value", () => {
  assert.equal(
    checkoutTokenSchema.safeParse({
      token: "a".repeat(64)
    }).success,
    true
  );

  assert.equal(
    checkoutTokenSchema.safeParse({
      token: "invalid"
    }).success,
    false
  );
});

const cart = {
  currency: "INR",
  subtotal: 49900,
  revision: 1,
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

test("Shipping policy changes invalidate checkout", () => {
  assert.notEqual(
    fingerprint(cart, 1),
    fingerprint(cart, 2)
  );
});

test("Cart revision changes invalidate checkout", () => {
  assert.notEqual(
    fingerprint(cart, 1),
    fingerprint({
      ...cart,
      revision: 2
    }, 1)
  );
});

test("Price changes invalidate checkout", () => {
  assert.notEqual(
    fingerprint(cart, 1),
    fingerprint({
      ...cart,
      subtotal: 59900
    }, 1)
  );
});

test("Checkout validity is 15 minutes", () => {
  assert.equal(CHECKOUT_TTL_MS, 900000);
});
