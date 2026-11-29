const {
  getCartImage
} = require("./cartImageService");

const {
  createOrderImageSnapshot
} = require("./orderImageSnapshot");

const Product = require("../models/Product");
const Variant = require("../models/ProductVariant");
const Category = require("../models/Category");

const {
  availableQuantity,
  validPrice
} = require("./storefrontPresentation");

function calculateLine(item, product, variant, categoryActive) {
  const unavailable = reason => ({
    ...item,
    available: false,
    reason,
    name: "Unavailable product",
    slug: "",
    image: null,
    unitPrice: null,
    lineTotal: 0
  });

  if (
    !product ||
    product.status !== "published" ||
    !categoryActive
  ) {
    return unavailable("PRODUCT_UNAVAILABLE");
  }

  const variable = product.productType === "variable";

  if (
    variable &&
    (
      !variant ||
      variant.isActive !== true ||
      String(variant.productId) !== item.productId
    )
  ) {
    return unavailable("VARIANT_UNAVAILABLE");
  }

  if (!variable && item.variantId) {
    return unavailable("INVALID_VARIANT");
  }

  const target = variable ? variant : product;

  if (!validPrice(target)) {
    return unavailable("PRICE_UNAVAILABLE");
  }

  const sufficientStock =
    (!variable && product.trackInventory === false) ||
    availableQuantity(target) >= item.quantity;

  return {
    ...item,
    name: product.name,
    slug: product.slug,
    brandName: product.brandName || "",
    sku: target.sku,
    options: variable
      ? (variant.options || []).map(option => ({
          name: option.name,
          value: option.value
        }))
      : [],
    netQuantity:
      target.netQuantity || product.netQuantity || "",
    unitPrice: target.sellingPrice,
    mrp: target.mrp,
    available: sufficientStock,
    reason: sufficientStock ? null : "INSUFFICIENT_STOCK",
    lineTotal: sufficientStock
      ? target.sellingPrice * item.quantity
      : 0
  };
}

async function quoteCart(items, session = null) {
  const productIds = [...new Set(
    items.map(item => item.productId)
  )];

  const variantIds = [...new Set(
    items.map(item => item.variantId).filter(Boolean)
  )];

  const products = await
    Product.find({ _id: { $in: productIds } })
      .select(
        "name slug brandName status productType categoryId " +
        "sku sellingPrice mrp stockQuantity reservedQuantity " +
        "trackInventory netQuantity images"
      )
      .session(session).lean();

  const variants = await Variant.find({ _id: { $in: variantIds } })
      .select(
        "productId isActive sku options sellingPrice mrp " +
        "stockQuantity reservedQuantity netQuantity imageId"
      )
      .session(session).lean();

  const categories = await Category.find({
    _id: { $in: products.map(product => product.categoryId) }
  }).select("isActive parentId").session(session).lean();

  const parents = await Category.find({
    _id: {
      $in: categories.map(category => category.parentId)
        .filter(Boolean)
    }
  }).select("isActive parentId").session(session).lean();

  const productMap = new Map(
    products.map(item => [String(item._id), item])
  );

  const variantMap = new Map(
    variants.map(item => [String(item._id), item])
  );

  const categoryMap = new Map(
    categories.map(item => [String(item._id), item])
  );

  const parentMap = new Map(
    parents.map(item => [String(item._id), item])
  );

  const lines = await Promise.all(items.map(async item => {
    const product = productMap.get(item.productId);
    const variant = variantMap.get(item.variantId);

    const category = categoryMap.get(
      String(product?.categoryId)
    );

    const active = category?.isActive === true &&
      (
        !category.parentId ||
        (parentMap.get(String(category.parentId))
          ?.isActive === true &&
          !parentMap.get(String(category.parentId))
            ?.parentId)
      );

    const line = calculateLine(
      item, product, variant, active
    );

    if (!session && active && line.unitPrice !== null) {
      line.image = await getCartImage(product, variant);
    } else {
      line.image = null;
    }

    // Preserve a trusted storage reference only for
    // transactional checkout quotes.
    // Never persist temporary signed image URLs.
    if (session && line.available === true) {
      line.imageSnapshot = createOrderImageSnapshot(
        product,
        variant
      );
    }

    return line;
  }));

  return {
    currency: "INR",
    items: lines,
    itemCount: items.reduce(
      (total, item) => total + item.quantity, 0
    ),
    subtotal: lines.reduce(
      (total, item) => total + item.lineTotal, 0
    ),
    canCheckout:
      lines.length > 0 &&
      lines.every(item => item.available),
    taxInclusive: true
  };
}

module.exports = {
  calculateLine,
  quoteCart
};
