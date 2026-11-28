const Product = require("../models/Product");
const Variant = require("../models/ProductVariant");

const CatalogError = require("../utils/catalogError");

const {
  getAvailableStock
} = require("./inventoryCalculation");

function summarizeItem(item, trackInventory = true) {
  const stockQuantity = item.stockQuantity ?? 0;
  const reservedQuantity = item.reservedQuantity ?? 0;
  const lowStockThreshold = item.lowStockThreshold ?? 5;

  const availableQuantity = getAvailableStock(
    stockQuantity,
    reservedQuantity
  );

  return {
    sku: item.sku,
    stockQuantity,
    reservedQuantity,
    availableQuantity,
    lowStockThreshold,
    trackInventory,
    isLowStock:
      trackInventory &&
      availableQuantity <= lowStockThreshold,
    isOutOfStock:
      trackInventory &&
      availableQuantity === 0
  };
}

function buildInventorySummary(product, variants = []) {
  const productType = product.productType || "simple";

  const base = {
    productId: String(product._id),
    productType,
    productVersion: product.__v,
    status: product.status,
    trackInventory: product.trackInventory !== false,
    allowBackorders: product.allowBackorders === true
  };

  if (productType === "simple") {
    return {
      ...base,
      ...summarizeItem(product, base.trackInventory),
      variants: []
    };
  }

  const items = variants.map(variant => ({
    variantId: String(variant._id),
    options: variant.options,
    isActive: variant.isActive === true,
    ...summarizeItem(variant)
  }));

  const active = items.filter(item => item.isActive);

  const sum = (rows, key) =>
    rows.reduce((total, item) => total + item[key], 0);

  return {
    ...base,

    stockQuantity: sum(items, "stockQuantity"),
    reservedQuantity: sum(items, "reservedQuantity"),
    availableQuantity: sum(items, "availableQuantity"),

    activeAvailableQuantity:
      sum(active, "availableQuantity"),

    variantCount: items.length,
    activeVariantCount: active.length,

    lowStockVariantCount:
      active.filter(item => item.isLowStock).length,

    outOfStockVariantCount:
      active.filter(item => item.isOutOfStock).length,

    isLowStock:
      active.some(item => item.isLowStock),

    isOutOfStock:
      active.length === 0 ||
      active.every(item => item.isOutOfStock),

    variants: items
  };
}

async function getSummary(productId) {
  const product = await Product.findById(productId).lean();

  if (!product) {
    throw new CatalogError(
      404,
      "PRODUCT_NOT_FOUND",
      "Product not found"
    );
  }

  const variants = product.productType === "variable"
    ? await Variant.find({ productId })
        .sort({ displayOrder: 1, _id: 1 })
        .lean()
    : [];

  const latest = await Product.findById(productId)
    .select("__v")
    .lean();

  if (!latest || latest.__v !== product.__v) {
    throw new CatalogError(
      409,
      "PRODUCT_UPDATE_CONFLICT",
      "Inventory changed. Reload and try again."
    );
  }

  return buildInventorySummary(product, variants);
}

module.exports = {
  summarizeItem,
  buildInventorySummary,
  getSummary
};
