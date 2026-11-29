const express = require("express");

const {
  rateLimit
} = require("express-rate-limit");

const requireDatabase =
  require("../middlewares/requireDatabase");

const requireCustomerOrigin =
  require("../middlewares/requireCustomerOrigin");

const requireCustomerAuth =
  require("../middlewares/requireCustomerAuth");

const CatalogError =
  require("../utils/catalogError");

const service =
  require("../services/checkoutService");

const validation =
  require("../validators/checkoutValidation");

function parse(schema, input) {
  const result = schema.safeParse(input);

  if (!result.success) {
    throw new CatalogError(
      400,
      "INVALID_CHECKOUT_INPUT",
      "Invalid checkout information."
    );
  }

  return result.data;
}

function handle(operation) {
  return async (req, res) => {
    res.set("Cache-Control", "no-store");

    try {
      const checkout = await operation(req);

      return res.json({
        success: true,
        data: { checkout }
      });
    } catch (error) {
      if (error instanceof CatalogError) {
        return res.status(error.statusCode).json({
          success: false,
          code: error.code,
          message: error.message
        });
      }

      console.error(
        "Checkout request failed:",
        error.name
      );

      return res.status(503).json({
        success: false,
        code: "CHECKOUT_UNAVAILABLE",
        message: "Checkout temporarily unavailable."
      });
    }
  };
}

module.exports = function createCheckoutRouter(
  authenticated
) {
  const router = express.Router();

  router.use(
    rateLimit({
      windowMs: 15 * 60 * 1000,
      limit: 60,
      standardHeaders: "draft-8",
      legacyHeaders: false
    }),
    requireCustomerOrigin,
    requireDatabase
  );

  if (authenticated) {
    router.use(requireCustomerAuth);
  }

  const owner = req =>
    authenticated ? req.customer.id : null;

  router.post("/", handle(req =>
    service.createCheckout(
      owner(req),
      parse(
        authenticated
          ? validation.customerCheckoutSchema
          : validation.guestCheckoutSchema,
        req.body
      )
    )
  ));

  router.post("/validate", handle(req =>
    service.validateCheckout(
      owner(req),
      parse(
        validation.checkoutTokenSchema,
        req.body
      ).token
    )
  ));

  router.post("/payment", async (req, res) => {
    res.set("Cache-Control", "no-store");

    try {
      const input = parse(
        validation.checkoutTokenSchema,
        req.body
      );

      const payment = await require(
        "../services/paymentOrderService"
      ).createPaymentOrder(
        owner(req),
        input.token
      );

      return res.json({
        success: true,
        data: { payment }
      });
    } catch (error) {
      if (error instanceof CatalogError) {
        return res.status(error.statusCode).json({
          success: false,
          code: error.code,
          message: error.message
        });
      }

      console.error("Payment initiation failed:", error.name);

      return res.status(503).json({
        success: false,
        code: "PAYMENT_UNAVAILABLE",
        message: "Payment temporarily unavailable"
      });
    }
  });

  router.post("/payment/verify", async (req, res) => {
    res.set("Cache-Control", "no-store");

    try {
      const { z } = require("zod");

      const schema = z.object({
        token: z.string().regex(/^[a-f0-9]{64}$/),
        razorpay_order_id: z.string().max(100)
          .regex(/^order_[a-zA-Z0-9]+$/),
        razorpay_payment_id: z.string().max(100)
          .regex(/^pay_[a-zA-Z0-9]+$/),
        razorpay_signature: z.string()
          .regex(/^[a-fA-F0-9]{64}$/)
      }).strict();

      const input = parse(schema, req.body);

      const order = await require(
        "../services/paymentVerificationService"
      ).verifyPayment(owner(req), input);

      return res.json({
        success: true,
        data: { order }
      });
    } catch (error) {
      if (error instanceof CatalogError) {
        return res.status(error.statusCode).json({
          success: false,
          code: error.code,
          message: error.message
        });
      }

      console.error(
        "Payment verification failed:",
        error.name
      );

      return res.status(503).json({
        success: false,
        code: "PAYMENT_VERIFICATION_UNAVAILABLE",
        message: "Payment verification temporarily unavailable"
      });
    }
  });

  for (const [path, operation] of [
    ["/payment/status", "getPaymentStatus"],
    ["/payment/recover", "recoverPayment"]
  ]) {
    router.post(path, async (req, res) => {
      res.set("Cache-Control", "no-store");

      try {
        const input = parse(
          validation.checkoutTokenSchema,
          req.body
        );

        const payment = await require(
          "../services/paymentStatusService"
        )[operation](owner(req), input.token);

        return res.json({
          success: true,
          data: { payment }
        });
      } catch (error) {
        if (error instanceof CatalogError) {
          return res.status(error.statusCode).json({
            success: false,
            code: error.code,
            message: error.message
          });
        }

        return res.status(503).json({
          success: false,
          code: "PAYMENT_STATUS_UNAVAILABLE",
          message: "Payment status temporarily unavailable"
        });
      }
    });
  }

  return router;
};
