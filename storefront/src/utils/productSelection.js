export const MAX_PURCHASE_QUANTITY = 10;

export function getInitialVariant(product) {
  if (product.productType !== "variable") return null;

  return product.variants.find(v => v.inStock === true)
    || product.variants[0]
    || null;
}

export function getVariantLabel(variant) {
  return variant.options
    .map(option => `${option.name}: ${option.value}`)
    .join(" / ");
}

export function selectVariant(product, id) {
  if (product.productType !== "variable") return null;

  return product.variants.find(
    variant => variant.id === id &&
      variant.inStock === true
  ) || null;
}

export function getPurchaseDetails(product, variant) {
  const variable = product.productType === "variable";

  if (variable && !variant) {
    return {
      sellingPrice: null,
      mrp: null,
      savings: 0,
      discount: 0,
      inStock: false,
      netQuantity: "",
      sku: ""
    };
  }

  const sellingPrice = variable
    ? variant.sellingPrice
    : product.price.min;

  const mrp = variable
    ? variant.mrp
    : product.price.minMrp;

  if (
    !Number.isSafeInteger(sellingPrice) ||
    !Number.isSafeInteger(mrp) ||
    sellingPrice <= 0 ||
    mrp < sellingPrice
  ) {
    throw new Error("Invalid product pricing");
  }

  const savings = mrp - sellingPrice;

  return {
    sellingPrice,
    mrp,
    savings,
    discount: Math.floor(savings * 100 / mrp),
    inStock: variable
      ? variant.inStock === true
      : product.inStock === true,
    netQuantity: variable
      ? variant.netQuantity || ""
      : product.netQuantity || "",
    sku: variable ? variant.sku : product.sku
  };
}

export function getProductImage(product, variant) {
  const images = Array.isArray(product.images)
    ? product.images
    : [];

  return images.find(
    image => variant?.imageId &&
      image.id === variant.imageId
  ) || images.find(
    image => image.isPrimary === true
  ) || images[0] || null;
}

export function normalizeQuantity(value) {
  if (!Number.isSafeInteger(value)) return 1;

  return Math.min(
    MAX_PURCHASE_QUANTITY,
    Math.max(1, value)
  );
}

export function getRelatedProducts(items, productId) {
  const seen = new Set([productId]);

  return items.filter(item => {
    if (!item?.id || seen.has(item.id)) return false;
    seen.add(item.id);
    return true;
  }).slice(0, 4);
}
