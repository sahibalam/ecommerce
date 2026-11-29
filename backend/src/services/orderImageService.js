const Product = require("../models/Product");
const Variant = require("../models/ProductVariant");

const {
  createPreviewUrl
} = require("./storageService");

const {
  normalizeOrderImage,
  createOrderImageSnapshot
} = require("./orderImageSnapshot");

const objectIdPattern = /^[a-f0-9]{24}$/;

function validId(value) {
  return objectIdPattern.test(String(value || ""));
}

function resolveImageReference(
  item,
  product = null,
  variant = null
) {
  if (!item || !validId(item.productId)) {
    return null;
  }

  const saved = normalizeOrderImage(
    item.productId,
    item.imageSnapshot
  );

  if (saved) return saved;

  if (
    !product ||
    String(product._id) !== String(item.productId)
  ) {
    return null;
  }

  const matchingVariant =
    variant &&
    item.variantId &&
    String(variant._id) === String(item.variantId) &&
    String(variant.productId) === String(item.productId)
      ? variant
      : null;

  return createOrderImageSnapshot(
    product,
    matchingVariant
  );
}

async function signImage(
  reference,
  signer = createPreviewUrl
) {
  if (!reference) return null;

  try {
    const value = await signer(reference.key);

    if (typeof value !== "string") {
      return null;
    }

    const url = new URL(value);

    if (
      url.protocol !== "https:" ||
      url.username ||
      url.password ||
      !url.hostname
    ) {
      return null;
    }

    return {
      url: url.href,
      altText: reference.altText || ""
    };
  } catch {
    return null;
  }
}

async function resolveOrderImages(orders) {
  const items = orders.flatMap(
    order => order.items || []
  );

  const missingSnapshots = items.filter(item =>
    validId(item.productId) &&
    !normalizeOrderImage(
      item.productId,
      item.imageSnapshot
    )
  );

  const productIds = [...new Set(
    missingSnapshots.map(item =>
      String(item.productId)
    )
  )];

  const variantIds = [...new Set(
    missingSnapshots
      .filter(item => validId(item.variantId))
      .map(item => String(item.variantId))
  )];

  const [products, variants] = await Promise.all([
    productIds.length
      ? Product.find({
          _id: { $in: productIds },
          status: "published"
        })
          .select("status images")
          .maxTimeMS(10000)
          .lean()
      : [],

    variantIds.length
      ? Variant.find({
          _id: { $in: variantIds }
        })
          .select("productId imageId")
          .maxTimeMS(10000)
          .lean()
      : []
  ]);

  const productMap = new Map(
    products.map(product => [
      String(product._id),
      product
    ])
  );

  const variantMap = new Map(
    variants.map(variant => [
      String(variant._id),
      variant
    ])
  );

  const signedUrls = new Map();

  async function resolveItem(item) {
    const reference = resolveImageReference(
      item,
      productMap.get(String(item.productId)),
      variantMap.get(String(item.variantId))
    );

    if (!reference) {
      return { ...item, image: null };
    }

    if (!signedUrls.has(reference.key)) {
      signedUrls.set(
        reference.key,
        signImage(reference)
      );
    }

    const signed = await signedUrls.get(
      reference.key
    );

    return {
      ...item,
      image: signed
        ? {
            url: signed.url,
            altText: reference.altText || ""
          }
        : null
    };
  }

  return Promise.all(orders.map(async order => ({
    ...order,
    items: await Promise.all(
      (order.items || []).map(resolveItem)
    )
  })));
}

module.exports = {
  resolveImageReference,
  signImage,
  resolveOrderImages
};
