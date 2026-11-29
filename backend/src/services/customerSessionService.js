
const mongoose = require("mongoose");

const Customer = require("../models/Customer");
const CustomerSession = require("../models/CustomerSession");

const {
  generateAccessToken,
  verifyAccessToken,
  generateRefreshToken,
  hashRefreshToken,
  getRefreshTokenExpiry
} = require("../utils/customerToken");

function authenticationError() {
  const error = new Error("Invalid or expired customer session");
  error.statusCode = 401;
  return error;
}
function credentialsAreCurrent(customer, session) {
  const customerTimestamp = customer.passwordChangedAt
    ? new Date(customer.passwordChangedAt).getTime()
    : null;

  const sessionTimestamp = session.credentialChangedAt
    ? new Date(session.credentialChangedAt).getTime()
    : null;

  return customerTimestamp === sessionTimestamp;
}
function getPublicCustomer(customer) {
  return {
    id: String(customer._id),
    username: customer.username,
    email: customer.email,
    firstName: customer.firstName,
    lastName: customer.lastName,
    phoneNumber: customer.phoneNumber,
    emailVerified: customer.emailVerified === true,
    role: customer.role
  };
}

async function createCustomerSession(customer) {
  if (!customer || !customer.isActive || customer.role !== "customer") {
    throw authenticationError();
  }

  const sessionId = new mongoose.Types.ObjectId();

  const refreshToken = generateRefreshToken();
  const refreshTokenHash = hashRefreshToken(refreshToken);

  const expiresAt = getRefreshTokenExpiry();

  const accessToken = generateAccessToken(
    customer,
    sessionId
  );

  await CustomerSession.create({
    _id: sessionId,
    customerId: customer._id,
    refreshTokenHash,
    expiresAt,
    credentialChangedAt: customer.passwordChangedAt || null,
    revokedAt: null,
    lastUsedAt: new Date()
  });

  return {
    accessToken,
    refreshToken,
    sessionId: String(sessionId),
    expiresAt,
    customer: getPublicCustomer(customer)
  };
}

async function authenticateCustomerSession(accessToken) {
  let payload;

  try {
    payload = verifyAccessToken(accessToken);
  } catch {
    throw authenticationError();
  }

  const session = await CustomerSession.findOne({
    _id: payload.sid,
    customerId: payload.sub,
    revokedAt: null,
    expiresAt: { $gt: new Date() }
  }).lean();

  if (!session) {
    throw authenticationError();
  }

  const customer = await Customer.findOne({
    _id: payload.sub,
    isActive: true,
    role: "customer"
  }).lean();

  if (
  !customer ||
  customer.role !== payload.role ||
  !credentialsAreCurrent(customer, session)
) {
  throw authenticationError();
}

  return {
    customer: getPublicCustomer(customer),
    sessionId: String(session._id),
    expiresAt: session.expiresAt
  };
}

async function rotateCustomerSession(refreshToken) {
  let currentHash;

  try {
    currentHash = hashRefreshToken(refreshToken);
  } catch {
    throw authenticationError();
  }

  const session = await CustomerSession.findOne({
    refreshTokenHash: currentHash,
    revokedAt: null,
    expiresAt: { $gt: new Date() }
  }).lean();

  if (!session) {
    throw authenticationError();
  }

  const customer = await Customer.findOne({
    _id: session.customerId,
    isActive: true,
    role: "customer"
  }).lean();

  if (
  !customer ||
  !credentialsAreCurrent(customer, session)
) {
  throw authenticationError();
}

  const nextRefreshToken = generateRefreshToken();

  const nextRefreshTokenHash =
    hashRefreshToken(nextRefreshToken);

  const accessToken = generateAccessToken(
    customer,
    session._id
  );

  const updated = await CustomerSession.findOneAndUpdate(
    {
      _id: session._id,
      refreshTokenHash: currentHash,
      revokedAt: null,
      expiresAt: { $gt: new Date() }
    },
    {
      $set: {
        refreshTokenHash: nextRefreshTokenHash,
        lastUsedAt: new Date()
      }
    },
    {
      returnDocument: "after"
    }
  );

  if (!updated) {
    throw authenticationError();
  }

  return {
    accessToken,
    refreshToken: nextRefreshToken,
    sessionId: String(session._id),
    expiresAt: updated.expiresAt,
    customer: getPublicCustomer(customer)
  };
}

async function revokeCustomerSession(customerId, sessionId) {
  const result = await CustomerSession.updateOne(
    {
      _id: sessionId,
      customerId,
      revokedAt: null
    },
    {
      $set: {
        revokedAt: new Date()
      }
    }
  );

  return result.modifiedCount === 1;
}

async function revokeSessionByRefreshToken(refreshToken) {
  let refreshTokenHash;

  try {
    refreshTokenHash = hashRefreshToken(refreshToken);
  } catch {
    return false;
  }

  const result = await CustomerSession.updateOne(
    {
      refreshTokenHash,
      revokedAt: null
    },
    {
      $set: {
        revokedAt: new Date()
      }
    }
  );

  return result.modifiedCount === 1;
}

async function revokeAllCustomerSessions(customerId) {
  const now = new Date();

  const result = await CustomerSession.updateMany(
    {
      customerId,
      revokedAt: null,
      expiresAt: { $gt: now }
    },
    {
      $set: {
        revokedAt: now
      }
    }
  );

  return result.modifiedCount;
}

module.exports = {
  createCustomerSession,
  authenticateCustomerSession,
  rotateCustomerSession,
  revokeCustomerSession,
  revokeSessionByRefreshToken,
  revokeAllCustomerSessions,
  getPublicCustomer
};
