const express = require("express");

const requireDatabase =
  require("../middlewares/requireDatabase");

const requireCustomerOrigin =
  require("../middlewares/requireCustomerOrigin");

const requireCustomerAuth =
  require("../middlewares/requireCustomerAuth");

const CatalogError =
  require("../utils/catalogError");

const service =
  require("../services/customerOrderService");

const router = express.Router();

router.use(
  requireCustomerOrigin,
  requireDatabase,
  requireCustomerAuth
);

router.use((req, res, next) => {
  res.set("Cache-Control", "no-store");
  next();
});

function handle(operation) {
  return async (req, res) => {
    try {
      const data = await operation(req);

      return res.json({
        success: true,
        data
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
        "Customer order request failed:",
        error.name
      );

      return res.status(503).json({
        success: false,
        code: "CUSTOMER_ORDER_UNAVAILABLE",
        message: "Order history temporarily unavailable"
      });
    }
  };
}

router.get("/", handle(req =>
  service.listOrders(
    req.customer.id,
    req.query
  )
));

router.get("/:id", handle(async req => ({
  order: await service.getOrder(
    req.customer.id,
    req.params.id
  )
})));

module.exports = router;
