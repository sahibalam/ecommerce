const {
  getStorageConfig
} = require("../config/storage");

const {
  createPreviewUrl
} = require("./storageService");

const {
  publicImages
} = require("./storefrontPresentation");

function selectCartImage(product, variant) {
  const images = product?.images || [];

  const selected = variant?.imageId
    ? images.find(image =>
        String(image._id) === String(variant.imageId)
      )
    : null;

  return selected ||
    images.find(image => image.isPrimary === true) ||
    images[0] ||
    null;
}

async function getCartImage(product, variant) {
  if (!product || product.status !== "published") {
    return null;
  }

  const image = selectCartImage(product, variant);

  if (!image) return null;

  try {
    const config = getStorageConfig();

    const images = await publicImages(
      {
        _id: product._id,
        name: product.name,
        images: [image]
      },
      key => createPreviewUrl(key),
      config.previewExpirySeconds,
      false
    );

    return images[0] || null;
  } catch {
    return null;
  }
}

module.exports = {
  selectCartImage,
  getCartImage
};
