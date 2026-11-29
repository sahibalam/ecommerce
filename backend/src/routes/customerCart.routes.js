const express = require("express");

const requireDatabase =
  require("../middlewares/requireDatabase");

const requireCustomerAuth =
  require("../middlewares/requireCustomerAuth");

const requireCustomerOrigin =
  require("../middlewares/requireCustomerOrigin");

const controller =
  require("../controllers/cartController");

const router = express.Router();

router.use(
  require("../middlewares/cartRateLimit").customerCartLimiter,
  requireCustomerOrigin,
  requireDatabase,
  requireCustomerAuth
);

router.get("/", controller.get);
router.put("/", controller.update);
router.post("/merge", controller.merge);

module.exports = router;
