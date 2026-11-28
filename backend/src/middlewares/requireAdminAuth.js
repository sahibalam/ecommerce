
const getAdminAuthConfig = require(
  "../config/adminAuth"
);

const {
  authenticateAdminSession
} = require("../services/adminSessionService");

async function requireAdminAuth(req, res, next) {
  res.set("Cache-Control", "no-store");

  try {
    const config = getAdminAuthConfig();

    const accessToken =
      req.cookies?.[config.cookies.accessTokenName];

    if (!accessToken) {
      return res.status(401).json({
        success: false,
        message: "Admin authentication required",
        code: "ADMIN_AUTH_REQUIRED"
      });
    }

    const authentication =
      await authenticateAdminSession(accessToken);

    req.admin = authentication.admin;

    req.adminSessionId =
      authentication.sessionId;

    return next();

  } catch (error) {
    if (error.statusCode === 401) {
      return res.status(401).json({
        success: false,
        message: "Invalid or expired admin session",
        code: "ADMIN_SESSION_INVALID"
      });
    }

    console.error(
      "Admin authentication failed:",
      error.name
    );

    return res.status(503).json({
      success: false,
      message: "Authentication temporarily unavailable",
      code: "ADMIN_AUTH_UNAVAILABLE"
    });
  }
}

module.exports = requireAdminAuth;
