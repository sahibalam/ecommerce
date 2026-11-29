
const bcrypt = require("bcryptjs");
const getCustomerAuthConfig = require("../config/customerAuth");

function validatePassword(password) {
  if (typeof password !== "string") {
    throw new Error("Password must be a string");
  }

  if (password.length < 12) {
    throw new Error(
      "Password must contain at least 12 characters"
    );
  }

  if (Buffer.byteLength(password, "utf8") > 72) {
    throw new Error(
      "Password must not exceed 72 UTF-8 bytes"
    );
  }

  return true;
}

async function hashPassword(password) {
  validatePassword(password);

  const config = getCustomerAuthConfig();

  return bcrypt.hash(
    password,
    config.bcryptRounds
  );
}

async function verifyPassword(password, passwordHash) {
  if (
    typeof password !== "string" ||
    typeof passwordHash !== "string" ||
    Buffer.byteLength(password, "utf8") > 72
  ) {
    return false;
  }

  return bcrypt.compare(
    password,
    passwordHash
  );
}

module.exports = {
  validatePassword,
  hashPassword,
  verifyPassword
};
