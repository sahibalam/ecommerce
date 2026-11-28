
const express = require("express");

const healthRoutes = require("./health.routes");

const adminAuthRoutes = require(
  "./adminAuth.routes"
);

const router = express.Router();

router.use("/health", healthRoutes);

router.use("/admin/auth", adminAuthRoutes);

module.exports = router;
