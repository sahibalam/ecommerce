const express = require("express");

const requireAdminOrigin =
  require("../middlewares/requireAdminOrigin");

const requireDatabase =
  require("../middlewares/requireDatabase");

const requireAdminAuth =
  require("../middlewares/requireAdminAuth");

const service =
  require("../services/shippingSettingsService");

const CatalogError =
  require("../utils/catalogError");

const router = express.Router();

router.use(
  requireAdminOrigin,
  requireDatabase,
  requireAdminAuth
);

router.use((req, res, next) => {
  if (req.admin?.role !== "owner") {
    return res.status(403).json({
      success: false,
      code: "SHIPPING_ACCESS_DENIED",
      message: "Owner access required"
    });
  }

  next();
});

function handle(operation) {
  return async (req, res) => {
    res.set("Cache-Control", "no-store");

    try {
      return res.json({
        success: true,
        data: {
          settings: await operation(req)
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
        "Shipping request failed:",
        error.name
      );

      return res.status(503).json({
        success: false,
        code: "SHIPPING_UNAVAILABLE",
        message: "Shipping temporarily unavailable"
      });
    }
  };
}

router.get("/", handle(
  () => service.getShippingSettings()
));

router.patch("/", handle(
  req => service.updateShippingSettings(
    req.admin.id,
    req.body
  )
));

module.exports = router;
