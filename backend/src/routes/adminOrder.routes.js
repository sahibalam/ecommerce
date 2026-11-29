const express = require("express");

const requireDatabase =
  require("../middlewares/requireDatabase");

const requireAdminOrigin =
  require("../middlewares/requireAdminOrigin");

const requireAdminAuth =
  require("../middlewares/requireAdminAuth");

const CatalogError =
  require("../utils/catalogError");

const service =
  require("../services/adminOrderService");

const router = express.Router();

router.use(
  requireAdminOrigin,
  requireDatabase,
  requireAdminAuth
);

router.use((req, res, next) => {
  res.set("Cache-Control", "no-store");

  if (req.admin?.role !== "owner") {
    return res.status(403).json({
      success: false,
      code: "ORDER_ACCESS_DENIED",
      message: "Owner access required"
    });
  }

  next();
});

function handle(operation) {
  return async (req, res) => {
    try {
      return res.json({
        success: true,
        data: await operation(req)
      });
    } catch (error) {
      if (error instanceof CatalogError) {
        return res.status(error.statusCode).json({
          success: false,
          code: error.code,
          message: error.message
        });
      }

      console.error("Order request failed:", error.name);

      return res.status(503).json({
        success: false,
        code: "ORDER_UNAVAILABLE",
        message: "Order management temporarily unavailable"
      });
    }
  };
}

router.get("/", handle(req =>
  service.listOrders(req.query)
));

router.get("/:id", handle(async req => ({
  order: await service.getOrder(req.params.id)
})));

router.patch("/:id/status", handle(async req => ({
  order: await service.updateStatus(
    req.admin.id,
    req.params.id,
    req.body
  )
})));

module.exports = router;
