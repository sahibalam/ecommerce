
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

const controller = require(
  "../controllers/customerAuthController"
);

const router = express.Router();

router.use(requireCustomerOrigin);

router.use(requireDatabase);

router.post("/register", controller.register);

router.post(
  "/login",
  controller.login
);

router.post(
  "/refresh",
  controller.refresh
);

router.get(
  "/profile",
  requireCustomerAuth,
  controller.profile
);

router.post(
  "/logout",
  controller.logout
);

router.post(
  "/logout-all",
  requireCustomerAuth,
  controller.logoutAll
);
router.post(
  "/change-password",
  requireCustomerAuth,
  controller.changePassword
);
module.exports = router;
