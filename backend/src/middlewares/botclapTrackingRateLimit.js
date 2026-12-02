"use strict";

const { rateLimit } = require("express-rate-limit");

module.exports = rateLimit({
  windowMs: 60 * 1000,
  limit: 120,
  standardHeaders: "draft-8",
  legacyHeaders: false,

  handler(req, res) {
    res.set("Cache-Control", "no-store");

    return res.status(429).json({
      success: false,
      authorized: false,
      code: "TRACKING_RATE_LIMIT"
    });
  }
});
