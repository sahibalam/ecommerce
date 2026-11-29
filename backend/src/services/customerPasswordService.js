
const Customer = require("../models/Customer");
const CustomerSession = require("../models/CustomerSession");

const {
  validatePassword,
  hashPassword,
  verifyPassword
} = require("../utils/customerPassword");

const {
  createRateLimitKey,
  consumeLoginAttempt
} = require("./customerLoginRateLimit");

function requestError(statusCode, code, message) {
  const error = new Error(message);

  error.statusCode = statusCode;
  error.code = code;

  return error;
}

async function changeCustomerPassword({
  customerId,
  currentPassword,
  newPassword,
  confirmPassword
}) {
  if (
    typeof currentPassword !== "string" ||
    !currentPassword.length ||
    Buffer.byteLength(currentPassword, "utf8") > 72
  ) {
    throw requestError(
      400,
      "INVALID_CURRENT_PASSWORD",
      "Current password is required"
    );
  }

  try {
    validatePassword(newPassword);
  } catch {
    throw requestError(
      400,
      "INVALID_NEW_PASSWORD",
      "New password must contain at least 12 characters and must not exceed 72 bytes"
    );
  }

  if (newPassword !== confirmPassword) {
    throw requestError(
      400,
      "PASSWORD_CONFIRMATION_MISMATCH",
      "New passwords do not match"
    );
  }

  if (currentPassword === newPassword) {
    throw requestError(
      400,
      "PASSWORD_UNCHANGED",
      "New password must be different from current password"
    );
  }

  const limit = await consumeLoginAttempt(
    createRateLimitKey(
      "password-change",
      customerId
    )
  );

  if (!limit.allowed) {
    const error = requestError(
      429,
      "PASSWORD_CHANGE_RATE_LIMITED",
      "Too many password change attempts"
    );

    error.retryAfter = limit.retryAfter;

    throw error;
  }

  const customer = await Customer.findOne({
    _id: customerId,
    role: "customer",
    isActive: true
  }).select("+passwordHash");

  if (!customer) {
    throw requestError(
      401,
      "CUSTOMER_ACCOUNT_UNAVAILABLE",
      "Customer account is unavailable"
    );
  }

  const matches = await verifyPassword(
    currentPassword,
    customer.passwordHash
  );

  if (!matches) {
    throw requestError(
      401,
      "INCORRECT_CURRENT_PASSWORD",
      "Current password is incorrect"
    );
  }

  const passwordHash =
    await hashPassword(newPassword);

  const previousTimestamp =
    customer.passwordChangedAt || null;

  const passwordChangedAt = new Date(
    Math.max(
      Date.now(),
      previousTimestamp
        ? previousTimestamp.getTime() + 1
        : 0
    )
  );

  const updated = await Customer.updateOne(
    {
      _id: customer._id,
      isActive: true,
      passwordHash: customer.passwordHash,
      passwordChangedAt: previousTimestamp
    },
    {
      $set: {
        passwordHash,
        passwordChangedAt
      }
    }
  );

  if (updated.modifiedCount !== 1) {
    throw requestError(
      409,
      "PASSWORD_CHANGE_CONFLICT",
      "Account credentials changed. Please sign in again"
    );
  }

  // Old sessions are already logically invalid because
  // their credential timestamp no longer matches.
  // Mark those sessions revoked as well.

  try {
    await CustomerSession.updateMany(
      {
        customerId: customer._id,
        revokedAt: null,
       $or: [
  {
    credentialChangedAt: {
      $lt: passwordChangedAt
    }
  },
  {
    credentialChangedAt: null
  }
]
      },
      {
        $set: {
          revokedAt: new Date()
        }
      }
    );
  } catch (error) {
    console.error(
      "Password change session cleanup failed:",
      error.name
    );
  }

  return {
    passwordChangedAt,
    requiresLogin: true
  };
}

module.exports = {
  changeCustomerPassword
};
