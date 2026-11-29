const express = require("express");

const requireDatabase =
  require("../middlewares/requireDatabase");

const requireCustomerOrigin =
  require("../middlewares/requireCustomerOrigin");

const requireCustomerAuth =
  require("../middlewares/requireCustomerAuth");

const controller =
  require("../controllers/customerAddressController");

const router = express.Router();

router.use(requireCustomerOrigin);
router.use(requireDatabase);
router.use(requireCustomerAuth);

router.get("/", controller.list);
router.get("/:id", controller.get);
router.post("/", controller.create);
router.patch("/:id/default", controller.setDefault);
router.patch("/:id", controller.update);
router.delete("/:id", controller.remove);

module.exports = router;
