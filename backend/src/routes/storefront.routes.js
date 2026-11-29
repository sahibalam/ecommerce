const express = require("express");

const requireDatabase =
  require("../middlewares/requireDatabase");

const controller =
  require("../controllers/storefrontController");

const router = express.Router();

router.get(
  "/categories",
  requireDatabase,
  controller.listCategories
);

router.get(
  "/collections",
  requireDatabase,
  controller.listCollections
);

router.get(
  "/products",
  requireDatabase,
  controller.listProducts
);

router.get(
  "/products/:slug",
  requireDatabase,
  controller.getProduct
);

router.post(
  "/cart/quote",
  require("../middlewares/cartRateLimit").quoteLimiter,
  require("../middlewares/requireCustomerOrigin"),
  requireDatabase,
  require("../controllers/cartController").quote
);

module.exports = router;
