
const crypto = require("node:crypto");
const jwt = require("jsonwebtoken");
const getCustomerAuthConfig = require("../config/customerAuth");

function generateAccessToken(customer, sessionId) {
  const config = getCustomerAuthConfig();

  return jwt.sign(
    {
      role: customer.role,
      sid: String(sessionId),
      type: "customer_access"
    },
    config.jwtSecret,
    {
      algorithm: config.jwtAlgorithm,
      issuer: config.jwtIssuer,
      audience: config.jwtAudience,
      subject: String(customer._id),
      expiresIn: config.accessTokenTTL,
      jwtid: crypto.randomUUID()
    }
  );
}

function verifyAccessToken(token) {
  const config = getCustomerAuthConfig();

  const payload = jwt.verify(
    token,
    config.jwtSecret,
    {
      algorithms: [config.jwtAlgorithm],
      issuer: config.jwtIssuer,
      audience: config.jwtAudience
    }
  );

  if (
    !payload ||
    typeof payload !== "object" ||
    payload.type !== "customer_access" ||
    !/^[a-f0-9]{24}$/i.test(payload.sub || "") ||
    !/^[a-f0-9]{24}$/i.test(payload.sid || "") ||
    payload.role !== "customer" ||
    !Number.isInteger(payload.exp)
  ) {
    throw new Error("Invalid customer access token");
  }

  return payload;
}

function generateRefreshToken() {
  return crypto.randomBytes(64).toString("hex");
}

function hashRefreshToken(token) {
  if (
    typeof token !== "string" ||
    !/^[a-f0-9]{128}$/.test(token)
  ) {
    throw new Error("Invalid refresh token");
  }

  return crypto
    .createHash("sha256")
    .update(token)
    .digest("hex");
}

function getRefreshTokenExpiry() {
  const config = getCustomerAuthConfig();

  return new Date(
    Date.now() + config.refreshTokenTTL * 1000
  );
}

module.exports = {
  generateAccessToken,
  verifyAccessToken,
  generateRefreshToken,
  hashRefreshToken,
  getRefreshTokenExpiry
};
