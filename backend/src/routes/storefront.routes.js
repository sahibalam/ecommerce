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

module.exports = router;
