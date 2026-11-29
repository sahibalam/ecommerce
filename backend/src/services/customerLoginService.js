
const crypto = require("node:crypto");

const Customer = require("../models/Customer");

const {
  hashPassword,
  verifyPassword
} = require("../utils/customerPassword");

const {
  createRateLimitKey,
  consumeLoginAttempt
} = require("./customerLoginRateLimit");

const {
  createCustomerSession
} = require("./customerSessionService");

let dummyHashPromise;

function getDummyPasswordHash() {
  if (!dummyHashPromise) {
    dummyHashPromise = hashPassword(
      crypto.randomBytes(24).toString("hex")
    ).catch(error => {
      dummyHashPromise = undefined;
      throw error;
    });
  }

  return dummyHashPromise;
}

function invalidCredentials() {
  const error = new Error(
    "Invalid username or password"
  );

  error.statusCode = 401;
  error.code = "INVALID_CUSTOMER_CREDENTIALS";

  return error;
}

async function loginCustomer({
  username,
  password,
  clientIp
}) {
  const normalizedUsername =
    typeof username === "string"
      ? username.trim().toLowerCase()
      : "";

  if (
    !/^[a-z0-9._-]{3,50}$/.test(normalizedUsername) ||
    typeof password !== "string" ||
    !password.length ||
    Buffer.byteLength(password, "utf8") > 72
  ) {
    const error = new Error(
      "Valid username and password are required"
    );

    error.statusCode = 400;
    error.code = "INVALID_LOGIN_INPUT";

    throw error;
  }

  if (!clientIp) {
    const error = new Error(
      "Authentication temporarily unavailable"
    );

    error.statusCode = 503;

    throw error;
  }

  const ipLimit = await consumeLoginAttempt(
    createRateLimitKey("ip", clientIp)
  );

  const usernameLimit = ipLimit.allowed
    ? await consumeLoginAttempt(
        createRateLimitKey(
          "username",
          normalizedUsername
        )
      )
    : null;

  if (!ipLimit.allowed || !usernameLimit?.allowed) {
    const error = new Error(
      "Too many login attempts. Please try again later."
    );

    error.statusCode = 429;
    error.code = "CUSTOMER_LOGIN_RATE_LIMITED";

    error.retryAfter = Math.max(
      ipLimit.allowed ? 0 : ipLimit.retryAfter,
      usernameLimit && !usernameLimit.allowed
        ? usernameLimit.retryAfter
        : 0
    );

    throw error;
  }

  const dummyHash = await getDummyPasswordHash();

  const customer = await Customer.findOne({
    username: normalizedUsername
  }).select("+passwordHash");

  const passwordMatches = await verifyPassword(
    password,
    customer?.passwordHash || dummyHash
  );

  if (
    !customer ||
    !passwordMatches ||
    !customer.isActive ||
    customer.role !== "customer"
  ) {
    throw invalidCredentials();
  }

  const updated = await Customer.updateOne(
    {
      _id: customer._id,
      isActive: true,
      passwordHash: customer.passwordHash
    },
    {
      $set: {
        lastLoginAt: new Date()
      }
    }
  );

  if (!updated.matchedCount) {
    throw invalidCredentials();
  }

  return createCustomerSession(customer);
}

module.exports = {
  loginCustomer
};
