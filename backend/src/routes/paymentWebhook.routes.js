const express = require("express");

const requireDatabase = require(
  "../middlewares/requireDatabase"
);

const CatalogError = require("../utils/catalogError");

const {
  receiveWebhook
} = require("../services/paymentWebhookService");

const router = express.Router();

router.post(
  "/razorpay",
  express.raw({
    type: "application/json",
    limit: "256kb"
  }),
  requireDatabase,
  async (req, res) => {
    res.set("Cache-Control", "no-store");

    try {
      const result = await receiveWebhook(
        req.body,
        req.get("x-razorpay-signature"),
        req.get("x-razorpay-event-id")
      );

      return res.json({
        success: true,
        ...result
      });
    } catch (error) {
      if (error instanceof CatalogError) {
        return res.status(error.statusCode).json({
          success: false,
          code: error.code
        });
      }

      console.error(
        "Webhook receiver failed:",
        error.name
      );

      return res.status(503).json({
        success: false,
        code: "WEBHOOK_UNAVAILABLE"
      });
    }
  }
);

module.exports = router;
