const Product = require("../models/Product");
const Variant = require("../models/ProductVariant");
const CatalogError = require("../utils/catalogError");

function normalizeSku(value) {
  if (typeof value !== "string") {
    throw new CatalogError(
      400,
      "INVALID_SKU",
      "Invalid SKU"
    );
  }

  const sku = value.trim().toUpperCase();

  if (!/^[A-Z0-9][A-Z0-9._-]{1,79}$/.test(sku)) {
    throw new CatalogError(
      400,
      "INVALID_SKU",
      "Invalid SKU"
    );
  }

  return sku;
}

// Must be called inside withCatalogTransaction.
async function assertSkuAvailable(
  value,
  session,
  exclusions = {}
) {
  if (!session?.inTransaction()) {
    throw new Error("SKU validation requires a transaction");
  }

  const sku = normalizeSku(value);

  const productFilter = { sku };
  const variantFilter = { sku };

  if (exclusions.productId) {
    productFilter._id = {
      $ne: exclusions.productId
    };
  }

  if (exclusions.variantId) {
    variantFilter._id = {
      $ne: exclusions.variantId
    };
  }

  const product = await Product
    .exists(productFilter)
    .session(session);

  const variant = await Variant
    .exists(variantFilter)
    .session(session);

  if (product || variant) {
    throw new CatalogError(
      409,
      "SKU_ALREADY_EXISTS",
      "SKU is already assigned to another item"
    );
  }

  return sku;
}

module.exports = {
  normalizeSku,
  assertSkuAvailable
};
