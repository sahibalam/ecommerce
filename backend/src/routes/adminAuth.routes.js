
const express = require("express");

const requireDatabase = require(
  "../middlewares/requireDatabase"
);

const requireAdminOrigin = require(
  "../middlewares/requireAdminOrigin"
);

const requireAdminAuth = require(
  "../middlewares/requireAdminAuth"
);

const controller = require(
  "../controllers/adminAuthController"
);

const router = express.Router();

router.use(requireAdminOrigin);

router.use(requireDatabase);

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
  requireAdminAuth,
  controller.profile
);

router.post(
  "/logout",
  controller.logout
);

router.post(
  "/logout-all",
  requireAdminAuth,
  controller.logoutAll
);
router.post(
  "/change-password",
  requireAdminAuth,
  controller.changePassword
);
module.exports = router;
