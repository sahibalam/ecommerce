const { rateLimit } = require("express-rate-limit");

function createLimiter(limit) {
  return rateLimit({
    windowMs: 60 * 1000,
    limit,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    handler(req, res) {
      res.set("Cache-Control", "no-store");

      return res.status(429).json({
        success: false,
        code: "CART_RATE_LIMIT",
        message: "Too many cart requests. Try again shortly."
      });
    }
  });
}

module.exports = {
  quoteLimiter: createLimiter(60),
  customerCartLimiter: createLimiter(120)
};
