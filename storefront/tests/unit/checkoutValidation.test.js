import test from "node:test";
import assert from "node:assert/strict";

import {
  validateCheckoutContact,
  validateCheckoutDetails,
  checkoutCartFingerprint
} from "../../src/utils/checkoutValidation.js";

import {
  getRouteSeo
} from "../../src/utils/seo.js";

const address = {
  label: "Home",
  recipientName: "Test Customer",
  phoneNumber: "9876543210",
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

test("Email is normalized", () => {
  assert.equal(
    validateCheckoutContact(" TEST@example.com "),
    "test@example.com"
  );
});

test("Email is mandatory", () => {
  assert.throws(() => validateCheckoutContact(""));
});

test("Invalid email rejected", () => {
  assert.throws(() => validateCheckoutContact("test@"));
});

test("Valid delivery details accepted", () => {
  const result = validateCheckoutDetails(
    "test@example.com",
    address
  );

  assert.equal(
    result.address.phoneNumber,
    "+919876543210"
  );
});

test("Invalid delivery PIN rejected", () => {
  assert.throws(() => validateCheckoutDetails(
    "test@example.com",
    { ...address, pincode: "123" }
  ));
});

test("Invalid delivery phone rejected", () => {
  assert.throws(() => validateCheckoutDetails(
    "test@example.com",
    { ...address, phoneNumber: "1234" }
  ));
});

test("Price changes invalidate order review", () => {
  const cart = {
    currency: "INR",
    subtotal: 49900,
    items: []
  };

  assert.notEqual(
    checkoutCartFingerprint(cart),
    checkoutCartFingerprint({
      ...cart,
      subtotal: 59900
    })
  );
});

test("Revision changes invalidate order review", () => {
  const cart = {
    currency: "INR",
    subtotal: 49900,
    revision: 1,
    items: []
  };

  assert.notEqual(
    checkoutCartFingerprint(cart),
    checkoutCartFingerprint({
      ...cart,
      revision: 2
    })
  );
});

test("Checkout route is not indexable", () => {
  const seo = getRouteSeo(
    "/checkout", "", "Beauty Commerce"
  );

  assert.equal(
    seo.title,
    "Checkout | Beauty Commerce"
  );

  assert.equal(seo.indexable, false);
});
