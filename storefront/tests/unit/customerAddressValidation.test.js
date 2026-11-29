import test from "node:test";
import assert from "node:assert/strict";

import {
  validateAddress,
  normalizeMobile,
  emptyAddress,
  addressFormValues,
  addressError,
  MAX_ADDRESSES
} from "../../src/utils/customerAddressValidation.js";

import {
  INDIAN_STATES
} from "../../src/constants/indianStates.js";

import {
  safeAccountDestination
} from "../../src/utils/customerAuthValidation.js";

const valid = {
  ...emptyAddress(),
  recipientName: "Test Customer",
  phoneNumber: "9876543210",
  addressLine1: "123 Sample Building",
  addressLine2: "Sample Street",
  city: "Kolkata",
  state: "West Bengal",
  pincode: "700001"
};

test("valid address is normalized", () => {
  const result = validateAddress(valid);

  assert.equal(result.phoneNumber, "+919876543210");
  assert.equal(result.country, "India");
  assert.equal(result.alternatePhoneNumber, "");
  assert.equal(result.isDefault, false);
});

test("supports Indian international mobile format", () => {
  assert.equal(
    normalizeMobile("+91 98765 43210"),
    "+919876543210"
  );
});

test("supports optional alternate phone", () => {
  assert.equal(normalizeMobile("", true), "");
});

test("rejects invalid mobile formats", () => {
  for (const phone of [
    "",
    "123",
    "+12025550123",
    "1234567890",
    "+91987654321099"
  ]) {
    assert.throws(() => normalizeMobile(phone));
  }
});

test("supports all Indian states and UTs", () => {
  assert.equal(INDIAN_STATES.length, 36);

  for (const state of INDIAN_STATES) {
    assert.equal(
      validateAddress({ ...valid, state }).state,
      state
    );
  }
});

test("prefills customer name and optional phone", () => {
  const result = emptyAddress({
    firstName: "Test",
    lastName: "Customer",
    phoneNumber: "+919876543210"
  });

  assert.equal(result.recipientName, "Test Customer");
  assert.equal(result.phoneNumber, "+919876543210");
});

test("preserves default selection", () => {
  assert.equal(validateAddress({
    ...valid,
    isDefault: true
  }).isDefault, true);
});

test("trims text fields", () => {
  assert.equal(validateAddress({
    ...valid,
    city: " Kolkata "
  }).city, "Kolkata");
});

test("excludes internal ownership and identity fields", () => {
  const result = validateAddress({
    ...valid,
    customerId: "another",
    id: "another",
    role: "owner"
  });

  assert.ok(!("customerId" in result));
  assert.ok(!("id" in result));
  assert.ok(!("role" in result));
});

test("edit form excludes metadata", () => {
  const result = addressFormValues({
    ...valid,
    id: "sample",
    createdAt: "sample"
  });

  assert.ok(!("id" in result));
  assert.ok(!("createdAt" in result));
});

const invalid = [
  ["empty recipient", { recipientName: "" }],
  ["empty building", { addressLine1: "" }],
  ["empty locality", { addressLine2: "" }],
  ["empty city", { city: "" }],
  ["invalid state", { state: "Unknown" }],
  ["invalid label", { label: "Unknown" }],
  ["short PIN", { pincode: "123" }],
  ["long PIN", { pincode: "1234567" }],
  ["zero-leading PIN", { pincode: "000001" }],
  ["invalid phone", { phoneNumber: "123" }],
  ["invalid alternate", { alternatePhoneNumber: "123" }],
  ["long recipient", { recipientName: "x".repeat(101) }],
  ["long landmark", { landmark: "x".repeat(151) }]
];

for (const [name, patch] of invalid) {
  test(`rejects ${name}`, () => {
    assert.throws(() =>
      validateAddress({ ...valid, ...patch })
    );
  });
}

test("address limit matches backend", () => {
  assert.equal(MAX_ADDRESSES, 10);
});

test("address limit error is readable", () => {
  assert.match(addressError({
    response: {
      status: 409,
      data: { code: "ADDRESS_LIMIT_REACHED" }
    }
  }), /10 addresses/);
});

test("uncertain network failure requires refresh", () => {
  assert.match(addressError({
    request: {}
  }), /Refresh/);
});

test("address route is allowed after login", () => {
  assert.equal(
    safeAccountDestination("/account/addresses"),
    "/account/addresses"
  );
});

test("external redirects remain blocked", () => {
  assert.equal(
    safeAccountDestination("https://example.com"),
    "/account"
  );
});
