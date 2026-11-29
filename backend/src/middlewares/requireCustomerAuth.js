
const getCustomerAuthConfig = require(
  "../config/customerAuth"
);

const {
  authenticateCustomerSession
} = require("../services/customerSessionService");

async function requireCustomerAuth(req, res, next) {
  res.set("Cache-Control", "no-store");

  try {
    const config = getCustomerAuthConfig();

    const accessToken =
      req.cookies?.[config.cookies.accessTokenName];

    if (!accessToken) {
      return res.status(401).json({
        success: false,
        message: "Customer authentication required",
        code: "CUSTOMER_AUTH_REQUIRED"
      });
    }

    const authentication =
      await authenticateCustomerSession(accessToken);

    req.customer = authentication.customer;

    req.customerSessionId =
      authentication.sessionId;

    return next();

  } catch (error) {
    if (error.statusCode === 401) {
      return res.status(401).json({
        success: false,
        message: "Invalid or expired customer session",
        code: "CUSTOMER_SESSION_INVALID"
      });
    }

    console.error(
      "Customer authentication failed:",
      error.name
    );

    return res.status(503).json({
      success: false,
      message: "Authentication temporarily unavailable",
      code: "CUSTOMER_AUTH_UNAVAILABLE"
    });
  }
}

module.exports = requireCustomerAuth;
