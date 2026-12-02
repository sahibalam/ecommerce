"use strict";

const express = require("express");

const requireAdminOrigin =
  require("../middlewares/requireAdminOrigin");

const requireDatabase =
  require("../middlewares/requireDatabase");

const requireAdminAuth =
  require("../middlewares/requireAdminAuth");

const CatalogError =
  require("../utils/catalogError");

const service =
  require("../services/botclapSettingsService");

const router = express.Router();

router.use((req, res, next) => {
  res.set("Cache-Control", "no-store");
  next();
});

router.use(
  requireAdminOrigin,
  requireDatabase,
  requireAdminAuth
);

router.use((req, res, next) => {
  if (req.admin?.role !== "owner") {
    return res.status(403).json({
      success: false,
      code: "INTEGRATION_ACCESS_DENIED",
      message: "Owner access required"
    });
  }

  if (
    req.method !== "GET" &&
    req.method !== "HEAD" &&
    !req.is("application/json")
  ) {
    return res.status(415).json({
      success: false,
      code: "INVALID_CONTENT_TYPE",
      message: "JSON request required"
    });
  }

  next();
});

function handle(operation, field = "settings") {
  return async (req, res) => {
    try {
      const result = await operation(req);

      return res.json({
        success: true,
        data: {
          [field]: result
        }
      });

    } catch (error) {
      if (error instanceof CatalogError) {
        return res.status(error.statusCode).json({
          success: false,
          code: error.code,
          message: error.message
        });
      }

      console.error(
        "BotClap integration request failed:",
        error.name
      );

      return res.status(503).json({
        success: false,
        code: "INTEGRATION_UNAVAILABLE",
        message: "Integration temporarily unavailable"
      });
    }
  };
}

router.get("/", handle(
  () => service.getSettings()
));

router.patch("/", handle(
  req => service.updateSettings(
    req.admin.id,
    req.body
  )
));

router.patch("/order-tracking", handle(
  req => service.updateTrackingAuthorization(
    req.admin.id,
    req.body
  )
));

router.post("/test-connection", handle(
  req => service.testConnection(req.body),
  "connection"
));

module.exports = router;
