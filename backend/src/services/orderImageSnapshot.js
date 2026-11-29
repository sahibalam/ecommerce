const {
  selectCartImage
} = require("./cartImageService");

const objectIdPattern = /^[a-f0-9]{24}$/;

function normalizeOrderImage(productId, image) {
  const id = String(productId || "");

  if (
    !objectIdPattern.test(id) ||
    !image ||
    typeof image.key !== "string"
  ) {
    return null;
  }

  const keyPattern = new RegExp(
    "^products/" + id + "/[a-f0-9]{24}\\.webp$"
  );

  if (!keyPattern.test(image.key)) {
    return null;
  }

  return {
    key: image.key,
    altText:
      typeof image.altText === "string"
        ? image.altText.trim().slice(0, 200)
        : ""
  };
}

function createOrderImageSnapshot(product, variant) {
  if (!product || product.status !== "published") {
    return null;
  }

  const safeVariant =
    variant &&
    String(variant.productId) === String(product._id)
      ? variant
      : null;

  const image = selectCartImage(product, safeVariant);

  return normalizeOrderImage(product._id, image);
}

module.exports = {
  normalizeOrderImage,
  createOrderImageSnapshot
};
