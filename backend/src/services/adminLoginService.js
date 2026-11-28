
const crypto = require("node:crypto");

const Admin = require("../models/Admin");

const {
  hashPassword,
  verifyPassword
} = require("../utils/adminPassword");

const {
  createRateLimitKey,
  consumeLoginAttempt
} = require("./adminLoginRateLimit");

const {
  createAdminSession
} = require("./adminSessionService");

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
  error.code = "INVALID_ADMIN_CREDENTIALS";

  return error;
}

async function loginAdmin({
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
    error.code = "ADMIN_LOGIN_RATE_LIMITED";

    error.retryAfter = Math.max(
      ipLimit.allowed ? 0 : ipLimit.retryAfter,
      usernameLimit && !usernameLimit.allowed
        ? usernameLimit.retryAfter
        : 0
    );

    throw error;
  }

  const dummyHash = await getDummyPasswordHash();

  const admin = await Admin.findOne({
    username: normalizedUsername
  }).select("+passwordHash");

  const passwordMatches = await verifyPassword(
    password,
    admin?.passwordHash || dummyHash
  );

  if (
    !admin ||
    !passwordMatches ||
    !admin.isActive ||
    admin.role !== "owner"
  ) {
    throw invalidCredentials();
  }

  const updated = await Admin.updateOne(
    {
      _id: admin._id,
      isActive: true,
      passwordHash: admin.passwordHash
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

  return createAdminSession(admin);
}

module.exports = {
  loginAdmin
};
