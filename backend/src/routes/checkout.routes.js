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

  return router;
};
