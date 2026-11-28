import test from "node:test";
import assert from "node:assert/strict";

import {
  validateAdminPassword
} from "../src/utils/adminPasswordValidation.js";

const valid = {
  currentPassword: "OldPassword123!",
  newPassword: "NewPassword456!",
  confirmPassword: "NewPassword456!"
};

test("Valid password change input", () => {
  assert.equal(validateAdminPassword(valid), "");
});

test("Current password is required", () => {
  assert.notEqual(
    validateAdminPassword({
      ...valid,
      currentPassword: ""
    }),
    ""
  );
});

test("Short password is rejected", () => {
  assert.notEqual(
    validateAdminPassword({
      ...valid,
      newPassword: "short",
      confirmPassword: "short"
    }),
    ""
  );
});

test("Mismatched confirmation is rejected", () => {
  assert.notEqual(
    validateAdminPassword({
      ...valid,
      confirmPassword: "DifferentPassword123"
    }),
    ""
  );
});

test("Same password is rejected", () => {
  assert.notEqual(
    validateAdminPassword({
      ...valid,
      newPassword: valid.currentPassword,
      confirmPassword: valid.currentPassword
    }),
    ""
  );
});

test("Exactly 72 UTF-8 bytes are accepted", () => {
  const password = "a".repeat(72);

  assert.equal(
    validateAdminPassword({
      ...valid,
      newPassword: password,
      confirmPassword: password
    }),
    ""
  );
});

test("Password exceeding 72 bytes is rejected", () => {
  const password = "a".repeat(73);

  assert.notEqual(
    validateAdminPassword({
      ...valid,
      newPassword: password,
      confirmPassword: password
    }),
    ""
  );
});

test("Multibyte password length is validated", () => {
  const password = "🔐".repeat(19);

  assert.notEqual(
    validateAdminPassword({
      ...valid,
      newPassword: password,
      confirmPassword: password
    }),
    ""
  );
});

test("Oversized current password is rejected", () => {
  assert.notEqual(
    validateAdminPassword({
      ...valid,
      currentPassword: "a".repeat(73)
    }),
    ""
  );
});
