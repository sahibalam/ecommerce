const validation = require("../validators/cartValidation");
const pricing = require("../services/cartPricingService");
const service = require("../services/customerCartService");
const CatalogError = require("../utils/catalogError");

function parse(schema, input) {
  const result = schema.safeParse(input);

  if (!result.success) {
    throw new CatalogError(
      400,
      "INVALID_CART_INPUT",
      "Invalid cart items or quantity"
    );
  }

  return result.data;
}

function handle(operation) {
  return async (req, res) => {
    res.set("Cache-Control", "no-store");

    try {
      return res.json({
        success: true,
        data: {
          cart: await operation(req)
        }
      });
    } catch (error) {
      if (error instanceof CatalogError) {
        return res.status(error.statusCode).json({
          success: false,
          code: error.code,
          message: error.message
        });
      }

      console.error("Cart request failed", {
        name: error.name
      });

      return res.status(503).json({
        success: false,
        code: "CART_UNAVAILABLE",
        message: "Cart temporarily unavailable"
      });
    }
  };
}

module.exports = {
  merge: handle(req => service.mergeGuestCart(
    req.customer.id,
    parse(validation.mergeInput, req.body)
  )),
  quote: handle(req => pricing.quoteCart(
    parse(validation.cartInput, req.body).items
  )),

  get: handle(req =>
    service.getCart(req.customer.id)
  ),

  update: handle(req => service.updateCart(
    req.customer.id,
    parse(validation.updateInput, req.body)
  ))
};
