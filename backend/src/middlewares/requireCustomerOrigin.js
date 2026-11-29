
const env = require("../config/env");

function requireCustomerOrigin(req, res, next) {
  res.set("Cache-Control", "no-store");

  const allowedOrigins = env.CUSTOMER_CORS_ORIGINS;

  const origin = req.get("Origin");

  const safeMethods = [
    "GET",
    "HEAD",
    "OPTIONS"
  ];

  function rejectOrigin() {
    return res.status(403).json({
      success: false,
      message: "Customer request origin is not allowed",
      code: "CUSTOMER_ORIGIN_NOT_ALLOWED"
    });
  }

  if (!allowedOrigins.length) {
    return rejectOrigin();
  }

  if (origin && !allowedOrigins.includes(origin)) {
    return rejectOrigin();
  }

  if (safeMethods.includes(req.method)) {
    return next();
  }

  if (!origin) {
    return rejectOrigin();
  }

  if (!req.is("application/json")) {
    return res.status(415).json({
      success: false,
      message: "JSON content type is required",
      code: "UNSUPPORTED_CONTENT_TYPE"
    });
  }

  return next();
}

module.exports = requireCustomerOrigin;
