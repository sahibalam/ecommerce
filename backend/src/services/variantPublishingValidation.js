const CatalogError = require("../utils/catalogError");

function fail(code, message) {
  throw new CatalogError(409, code, message);
}

function validatePublishableVariants(product, variants) {
  if (product.productType !== "variable") return;

  const active = variants.filter(
    variant => variant.isActive === true
  );

  if (!active.length) {
    fail(
      "ACTIVE_VARIANT_REQUIRED",
      "Add at least one active variant before publishing"
    );
  }

  const imageIds = new Set(
    product.images.map(image => String(image._id))
  );

  for (const variant of variants) {
    if (
      variant.imageId &&
      !imageIds.has(String(variant.imageId))
    ) {
      fail(
        "INVALID_VARIANT_IMAGE",
        "Variant image must belong to the product"
      );
    }

    if (!variant.isActive) continue;

    if (
      !Number.isSafeInteger(variant.sellingPrice) ||
      !Number.isSafeInteger(variant.mrp) ||
      variant.sellingPrice <= 0 ||
      variant.sellingPrice > variant.mrp
    ) {
      fail(
        "VARIANT_PRICE_INVALID",
        "Every active variant requires valid positive pricing"
      );
    }

    if (
      !Number.isSafeInteger(variant.stockQuantity) ||
      !Number.isSafeInteger(variant.reservedQuantity) ||
      variant.stockQuantity < 0 ||
      variant.reservedQuantity < 0 ||
      variant.reservedQuantity > variant.stockQuantity
    ) {
      fail(
        "VARIANT_INVENTORY_INVALID",
        "Variant inventory requires review"
      );
    }
  }
}

module.exports = {
  validatePublishableVariants
};
