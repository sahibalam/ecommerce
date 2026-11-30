"use strict";

const express = require("express");

const requireDatabase =
  require("../middlewares/requireDatabase");

const service =
  require("../services/botclapSettingsService");

const router = express.Router();

router.use((req, res, next) => {
  res.set("Cache-Control", "no-store");
  next();
});

router.get(
  "/whatsapp",
  requireDatabase,
  async (req, res) => {
    try {
      return res.json({
        success: true,
        data: {
          whatsapp: await service.getPublicSettings()
        }
      });

    } catch {
      return res.status(503).json({
        success: false,
        code: "INTEGRATION_UNAVAILABLE",
        message: "Integration temporarily unavailable"
      });
    }
  }
);

module.exports = router;
