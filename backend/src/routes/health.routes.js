const express = require("express");

const env = require("../config/env");

const {
  connectDatabase
} = require("../config/database");

const router = express.Router();

// Application health check
router.get("/", (req, res) => {
  res.status(200).json({
    success: true,
    message: "Beauty Ecommerce API is running",
    data: {
      service: env.APP_NAME,
      version: env.API_VERSION,
      status: "healthy",
      timestamp: new Date().toISOString()
    }
  });
});

// Database readiness check
router.get("/ready", async (req, res) => {
  res.set("Cache-Control", "no-store");

  try {
    const connection = await connectDatabase();

    await connection.db.command(
      { ping: 1 },
      { timeoutMS: 5000 }
    );

    return res.status(200).json({
      success: true,
      message: "Application is ready",
      data: {
        service: env.APP_NAME,
        version: env.API_VERSION,
        status: "ready",
        database: "connected",
        timestamp: new Date().toISOString()
      }
    });

  } catch (error) {
    console.error("Readiness check failed:", error.name);

    return res.status(503).json({
      success: false,
      message: "Application is not ready",
      code: "SERVICE_NOT_READY",
      data: {
        status: "not_ready",
        database: "unavailable",
        timestamp: new Date().toISOString()
      }
    });
  }
});

module.exports = router;