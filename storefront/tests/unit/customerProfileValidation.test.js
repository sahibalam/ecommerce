import test from "node:test";
import assert from "node:assert/strict";

import {
  validateCustomerProfile
} from "../../src/utils/customerProfileValidation.js";

const valid = {
  firstName: "Test",
  lastName: "Customer",
  phoneNumber: "+919876543210"
};

test("accepts valid profile", () => {
  assert.deepEqual(validateCustomerProfile(valid), valid);
});

test("normalizes profile values", () => {
  assert.deepEqual(validateCustomerProfile({
    firstName: " Test ",
    lastName: " Customer ",
    phoneNumber: " +919876543210 "
  }), valid);
});

test("allows optional empty fields", () => {
  const input = {
    firstName: "Test",
    lastName: "",
    phoneNumber: ""
  };

  assert.deepEqual(validateCustomerProfile(input), input);
});

test("only sends editable profile fields", () => {
  assert.deepEqual(validateCustomerProfile({
    ...valid,
    role: "owner",
    email: "changed@example.invalid",
    emailVerified: true,
    customerId: "another-customer"
  }), valid);
});

for (const [name, patch] of [
  ["blank name", { firstName: " " }],
  ["long first name", { firstName: "a".repeat(81) }],
  ["long last name", { lastName: "a".repeat(81) }],
  ["local phone", { phoneNumber: "9876543210" }],
  ["invalid country code", { phoneNumber: "+0123456789" }],
  ["long phone", { phoneNumber: "+1234567890123456" }]
]) {
  test(`rejects ${name}`, () => {
    assert.throws(() =>
      validateCustomerProfile({ ...valid, ...patch })
    );
  });
}
