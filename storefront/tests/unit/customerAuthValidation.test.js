import test from "node:test";
import assert from "node:assert/strict";

import {
  validateRegistration,
  validatePassword,
  validatePasswordChange,
  safeAccountDestination,
  customerAuthError
} from "../../src/utils/customerAuthValidation.js";

const valid = {
  firstName: "Test",
  lastName: "",
  username: "TestCustomer",
  email: "TEST@example.invalid",
  phoneNumber: "",
  password: "Customer-Test-2026",
  confirmPassword: "Customer-Test-2026"
};

test("Registration normalization", () => {
  const result = validateRegistration(valid);
  assert.equal(result.username, "testcustomer");
  assert.equal(result.email, "test@example.invalid");
});

test("Registration payload allowlist", () => {
  const result = validateRegistration({
    ...valid,
    role: "owner",
    emailVerified: true
  });

  assert.equal(Object.hasOwn(result, "role"), false);
  assert.equal(Object.hasOwn(result, "emailVerified"), false);
});

for (const [name, patch] of [
  ["Empty name", { firstName: "" }],
  ["Invalid username", { username: "bad user" }],
  ["Invalid email", { email: "bad" }],
  ["Invalid phone", { phoneNumber: "123" }],
  ["Short password", { password: "short" }],
  ["Password mismatch", { confirmPassword: "wrong" }]
]) {
  test(name, () => {
    assert.throws(() =>
      validateRegistration({ ...valid, ...patch })
    );
  });
}

test("Optional phone and last name", () => {
  const result = validateRegistration(valid);
  assert.equal(result.phoneNumber, "");
  assert.equal(result.lastName, "");
});

test("International phone", () => {
  assert.equal(validateRegistration({
    ...valid,
    phoneNumber: "+919876543210"
  }).phoneNumber, "+919876543210");
});

test("Password byte limit", () => {
  assert.throws(() => validatePassword("a".repeat(73)));
  assert.throws(() => validatePassword("é".repeat(37)));
});

test("Password change validation", () => {
  const result = validatePasswordChange({
    currentPassword: "Customer-Test-2026",
    newPassword: "Updated-Customer-2026",
    confirmPassword: "Updated-Customer-2026"
  });

  assert.equal(result.newPassword, "Updated-Customer-2026");
});

test("Password reuse rejected", () => {
  assert.throws(() => validatePasswordChange({
    currentPassword: valid.password,
    newPassword: valid.password,
    confirmPassword: valid.password
  }));
});

for (const destination of [
  "https://example.invalid",
  "//example.invalid",
  "/admin",
  "/account/../admin",
  undefined,
  null
]) {
  test(`Unsafe destination: ${destination}`, () => {
    assert.equal(
      safeAccountDestination(destination),
      "/account"
    );
  });
}

test("Valid security destination", () => {
  assert.equal(
    safeAccountDestination("/account/security"),
    "/account/security"
  );
});

test("Rate-limit message", () => {
  assert.match(customerAuthError({
    response: { status: 429 }
  }), /Too many attempts/);
});

test("Server details not exposed", () => {
  assert.equal(customerAuthError({
    response: {
      status: 500,
      data: { message: "Private server error" }
    }
  }), "Account service is temporarily unavailable.");
});
