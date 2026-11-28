function availableQuantity(item) {
  const stock = item.stockQuantity ?? 0;
  const reserved = item.reservedQuantity ?? 0;

  if (
    !Number.isSafeInteger(stock) ||
    !Number.isSafeInteger(reserved) ||
    stock < 0 ||
    reserved < 0 ||
    reserved > stock
  ) {
    return 0;
  }

  return stock - reserved;
}

function validPrice(item) {
  return Number.isSafeInteger(item.sellingPrice) &&
    Number.isSafeInteger(item.mrp) &&
    item.sellingPrice > 0 &&
    item.mrp >= item.sellingPrice;
}

function publicVariant(variant) {
  if (variant.isActive !== true || !validPrice(variant)) {
    return null;
  }

  return {
    id: String(variant._id),
    options: (variant.options || []).map(option => ({
      name: option.name,
      value: option.value
    })),
    sku: variant.sku,
    mrp: variant.mrp,
    sellingPrice: variant.sellingPrice,
    netQuantity: variant.netQuantity || "",
    imageId: variant.imageId
      ? String(variant.imageId)
      : null,
    inStock: availableQuantity(variant) > 0
  };
}

function publicCatalog(item) {
  return {
    id: String(item._id),
    name: item.name,
    slug: item.slug,
    description: item.description || "",
    displayOrder: item.displayOrder ?? 0,
    seoTitle: item.seoTitle || "",
    seoDescription: item.seoDescription || "",
    ...(item.parentId !== undefined
      ? {
          parentId: item.parentId
            ? String(item.parentId)
            : null
        }
      : {}),
    ...(item.isFeatured !== undefined
      ? { isFeatured: item.isFeatured === true }
      : {})
  };
}

function publicProduct(product, images = [], detail = false) {
  const variable = product.productType === "variable";

  const variants = variable
    ? (product._publicVariants || [])
        .map(publicVariant)
        .filter(Boolean)
    : [];

  if (variable && variants.length === 0) return null;
  if (!variable && !validPrice(product)) return null;

  const prices = variable
    ? variants.map(item => item.sellingPrice)
    : [product.sellingPrice];

  const mrps = variable
    ? variants.map(item => item.mrp)
    : [product.mrp];

  const inStock = variable
    ? variants.some(item => item.inStock)
    : product.trackInventory === false ||
      availableQuantity(product) > 0;

  const item = {
    id: String(product._id),
    name: product.name,
    slug: product.slug,
    brandName: product.brandName || "",
    shortDescription: product.shortDescription || "",
    productType: variable ? "variable" : "simple",
    currency: "INR",
    sku: product.sku,
    category: product._publicCategory
      ? {
          id: String(product._publicCategory._id),
          name: product._publicCategory.name,
          slug: product._publicCategory.slug
        }
      : null,
    price: {
      min: Math.min(...prices),
      max: Math.max(...prices),
      minMrp: Math.min(...mrps),
      maxMrp: Math.max(...mrps)
    },
    inStock,
    netQuantity: product.netQuantity || "",
    isFeatured: product.isFeatured === true,
    isBestSeller: product.isBestSeller === true,
    isNewArrival: product.isNewArrival === true,
    thumbnail: images.find(image => image.isPrimary) || null
  };

  if (detail) {
    Object.assign(item, {
      description: product.description || "",
      ingredients: product.ingredients || "",
      benefits: product.benefits || [],
      skinTypes: product.skinTypes || [],
      hairTypes: product.hairTypes || [],
      howToUse: product.howToUse || "",
      safetyInstructions: product.safetyInstructions || "",
      shelfLife: product.shelfLife || "",
      countryOfOrigin: product.countryOfOrigin || "",
      manufacturer: product.manufacturer || "",
      seoTitle: product.seoTitle || "",
      seoDescription: product.seoDescription || "",
      images,
      variants
    });
  }

  return item;
}

async function publicImages(
  product,
  sign,
  expiresIn,
  primaryOnly = false
) {
  const id = String(product._id);

  if (!/^[a-f0-9]{24}$/.test(id)) return [];

  const pattern = new RegExp(
    "^products/" + id + "/[a-f0-9]{24}\\.webp$"
  );

  const images = (product.images || [])
    .filter(image =>
      typeof image.key === "string" &&
      pattern.test(image.key) &&
      (!primaryOnly || image.isPrimary === true)
    )
    .sort((a, b) =>
      (a.displayOrder ?? 0) - (b.displayOrder ?? 0)
    )
    .slice(0, primaryOnly ? 1 : 10);

  const result = await Promise.all(
    images.map(async image => {
      try {
        return {
          id: String(image._id),
          url: await sign(image.key),
          altText: image.altText || product.name,
          isPrimary: image.isPrimary === true,
          expiresIn
        };
      } catch {
        return null;
      }
    })
  );

  return result.filter(Boolean);
}

module.exports = {
  availableQuantity,
  validPrice,
  publicVariant,
  publicCatalog,
  publicProduct,
  publicImages
};
