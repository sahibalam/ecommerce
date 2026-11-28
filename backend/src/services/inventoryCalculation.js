const CatalogError = require("../utils/catalogError");

const MAX_STOCK = 100000000;

function fail(code, message, status = 409) {
  throw new CatalogError(status, code, message);
}

function validQuantity(value) {
  return Number.isSafeInteger(value) &&
    value >= 0 &&
    value <= MAX_STOCK;
}

function validateState(stock, reserved) {
  if (
    !validQuantity(stock) ||
    !validQuantity(reserved) ||
    reserved > stock
  ) {
    fail(
      "INVALID_INVENTORY_STATE",
      "Invalid inventory state"
    );
  }
}

function getAvailableStock(stock, reserved = 0) {
  validateState(stock, reserved);
  return stock - reserved;
}

function calculateMovement(state, type, quantity) {
  const stockBefore = state.stockQuantity;
  const reservedBefore = state.reservedQuantity ?? 0;

  validateState(stockBefore, reservedBefore);

  if (
    !Number.isSafeInteger(quantity) ||
    quantity === 0 ||
    Math.abs(quantity) > MAX_STOCK
  ) {
    fail(
      "INVALID_STOCK_QUANTITY",
      "Invalid stock quantity",
      400
    );
  }

  let stockAfter = stockBefore;
  let reservedAfter = reservedBefore;

  switch (type) {
    case "opening":
      if (
        stockBefore !== 0 ||
        reservedBefore !== 0 ||
        quantity < 0
      ) {
        fail(
          "INVALID_OPENING_STOCK",
          "Invalid opening stock"
        );
      }
      stockAfter += quantity;
      break;

    case "restock":
    case "return":
      if (quantity < 0) {
        fail(
          "INVALID_STOCK_QUANTITY",
          "Positive quantity required",
          400
        );
      }
      stockAfter += quantity;
      break;

    case "damage":
    case "expiry":
      if (quantity > 0) {
        fail(
          "INVALID_STOCK_QUANTITY",
          "Negative quantity required",
          400
        );
      }
      stockAfter += quantity;
      break;

    case "adjustment":
      stockAfter += quantity;
      break;

    case "reserve":
    case "release":
    case "sale":
      if (quantity < 0) {
        fail(
          "INVALID_STOCK_QUANTITY",
          "Positive quantity required",
          400
        );
      }

      if (type === "reserve") {
        reservedAfter += quantity;
      } else {
        reservedAfter -= quantity;

        if (type === "sale") {
          stockAfter -= quantity;
        }
      }
      break;

    default:
      fail(
        "INVALID_MOVEMENT_TYPE",
        "Invalid inventory movement type",
        400
      );
  }

  if (
    stockAfter < 0 ||
    reservedAfter < 0 ||
    reservedAfter > stockAfter
  ) {
    fail(
      "INSUFFICIENT_STOCK",
      "Insufficient available or reserved stock"
    );
  }

  validateState(stockAfter, reservedAfter);

  return {
    stockBefore,
    stockAfter,
    reservedBefore,
    reservedAfter,
    availableBefore:
      stockBefore - reservedBefore,
    availableAfter:
      stockAfter - reservedAfter
  };
}

module.exports = {
  MAX_STOCK,
  getAvailableStock,
  calculateMovement
};
