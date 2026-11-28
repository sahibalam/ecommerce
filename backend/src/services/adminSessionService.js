
const mongoose = require("mongoose");

const Admin = require("../models/Admin");
const AdminSession = require("../models/AdminSession");

const {
  generateAccessToken,
  verifyAccessToken,
  generateRefreshToken,
  hashRefreshToken,
  getRefreshTokenExpiry
} = require("../utils/adminToken");

function authenticationError() {
  const error = new Error("Invalid or expired admin session");
  error.statusCode = 401;
  return error;
}
function credentialsAreCurrent(admin, session) {
  const adminTimestamp = admin.passwordChangedAt
    ? new Date(admin.passwordChangedAt).getTime()
    : null;

  const sessionTimestamp = session.credentialChangedAt
    ? new Date(session.credentialChangedAt).getTime()
    : null;

  return adminTimestamp === sessionTimestamp;
}
function getPublicAdmin(admin) {
  return {
    id: String(admin._id),
    username: admin.username,
    email: admin.email,
    fullName: admin.fullName,
    role: admin.role
  };
}

async function createAdminSession(admin) {
  if (!admin || !admin.isActive || admin.role !== "owner") {
    throw authenticationError();
  }

  const sessionId = new mongoose.Types.ObjectId();

  const refreshToken = generateRefreshToken();
  const refreshTokenHash = hashRefreshToken(refreshToken);

  const expiresAt = getRefreshTokenExpiry();

  const accessToken = generateAccessToken(
    admin,
    sessionId
  );

  await AdminSession.create({
    _id: sessionId,
    adminId: admin._id,
    refreshTokenHash,
    expiresAt,
    credentialChangedAt: admin.passwordChangedAt || null,
    revokedAt: null,
    lastUsedAt: new Date()
  });

  return {
    accessToken,
    refreshToken,
    sessionId: String(sessionId),
    expiresAt,
    admin: getPublicAdmin(admin)
  };
}

async function authenticateAdminSession(accessToken) {
  let payload;

  try {
    payload = verifyAccessToken(accessToken);
  } catch {
    throw authenticationError();
  }

  const session = await AdminSession.findOne({
    _id: payload.sid,
    adminId: payload.sub,
    revokedAt: null,
    expiresAt: { $gt: new Date() }
  }).lean();

  if (!session) {
    throw authenticationError();
  }

  const admin = await Admin.findOne({
    _id: payload.sub,
    isActive: true,
    role: "owner"
  }).lean();

  if (
  !admin ||
  admin.role !== payload.role ||
  !credentialsAreCurrent(admin, session)
) {
  throw authenticationError();
}

  return {
    admin: getPublicAdmin(admin),
    sessionId: String(session._id),
    expiresAt: session.expiresAt
  };
}

async function rotateAdminSession(refreshToken) {
  let currentHash;

  try {
    currentHash = hashRefreshToken(refreshToken);
  } catch {
    throw authenticationError();
  }

  const session = await AdminSession.findOne({
    refreshTokenHash: currentHash,
    revokedAt: null,
    expiresAt: { $gt: new Date() }
  }).lean();

  if (!session) {
    throw authenticationError();
  }

  const admin = await Admin.findOne({
    _id: session.adminId,
    isActive: true,
    role: "owner"
  }).lean();

  if (
  !admin ||
  !credentialsAreCurrent(admin, session)
) {
  throw authenticationError();
}

  const nextRefreshToken = generateRefreshToken();

  const nextRefreshTokenHash =
    hashRefreshToken(nextRefreshToken);

  const accessToken = generateAccessToken(
    admin,
    session._id
  );

  const updated = await AdminSession.findOneAndUpdate(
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
    admin: getPublicAdmin(admin)
  };
}

async function revokeAdminSession(adminId, sessionId) {
  const result = await AdminSession.updateOne(
    {
      _id: sessionId,
      adminId,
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

  const result = await AdminSession.updateOne(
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

async function revokeAllAdminSessions(adminId) {
  const now = new Date();

  const result = await AdminSession.updateMany(
    {
      adminId,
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
  createAdminSession,
  authenticateAdminSession,
  rotateAdminSession,
  revokeAdminSession,
  revokeSessionByRefreshToken,
  revokeAllAdminSessions,
  getPublicAdmin
};
