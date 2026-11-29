const express = require("express");

const requireDatabase = require(
  "../middlewares/requireDatabase"
);

const requireCustomerOrigin = require(
  "../middlewares/requireCustomerOrigin"
);

const requireCustomerAuth = require(
  "../middlewares/requireCustomerAuth"
);

const {
  updateProfile
} = require("../controllers/customerProfileController");

const router = express.Router();

router.use(requireCustomerOrigin);
router.use(requireDatabase);
router.use(requireCustomerAuth);

router.patch("/", updateProfile);

module.exports = router;
