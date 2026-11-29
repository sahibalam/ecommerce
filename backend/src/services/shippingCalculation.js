const CatalogError = require("../utils/catalogError");

function calculateShipping(subtotal, settings) {
  if (
    !Number.isSafeInteger(subtotal) ||
    subtotal <= 0
  ) {
    throw new CatalogError(
      400,
      "INVALID_SUBTOTAL",
      "Invalid order subtotal"
    );
  }

  if (
    !settings ||
    settings.enabled !== true
  ) {
    throw new CatalogError(
      409,
      "SHIPPING_DISABLED",
      "Delivery orders are currently unavailable"
    );
  }

  if (
    settings.currency !== "INR" ||
    settings.country !== "India" ||
    !Number.isSafeInteger(settings.standardCharge) ||
    settings.standardCharge < 0 ||
    !Number.isSafeInteger(settings.freeShippingThreshold) ||
    settings.freeShippingThreshold < 1 ||
    typeof settings.freeShippingEnabled !== "boolean"
  ) {
    throw new CatalogError(
      503,
      "INVALID_SHIPPING_CONFIGURATION",
      "Shipping temporarily unavailable"
    );
  }

  const qualifiesForFreeShipping =
    settings.freeShippingEnabled &&
    subtotal >= settings.freeShippingThreshold;

  const shippingCharge = qualifiesForFreeShipping
    ? 0
    : settings.standardCharge;

  const totalPayable = subtotal + shippingCharge;

  if (!Number.isSafeInteger(totalPayable)) {
    throw new CatalogError(
      400,
      "INVALID_ORDER_TOTAL",
      "Invalid order total"
    );
  }

  return {
    currency: "INR",
    subtotal,
    shippingCharge,
    totalPayable,
    freeShipping: shippingCharge === 0,

    remainingForFreeShipping:
      settings.freeShippingEnabled
        ? Math.max(
            0,
            settings.freeShippingThreshold - subtotal
          )
        : null
  };
}

module.exports = {
  calculateShipping
};
