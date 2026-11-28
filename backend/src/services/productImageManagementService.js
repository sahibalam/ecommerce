const Product = require("../models/Product");
const Variant = require("../models/ProductVariant");

const {
  assertProductVersion,
  getProductVersion
} = require("../utils/productVersion");

const Cleanup =
  require("../models/ProductImageCleanup");

const CatalogError =
  require("../utils/catalogError");

const {
  withCatalogTransaction
} = require("./catalogTransaction");

const {
  getStorageConfig
} = require("../config/storage");

function fail(status, code, message) {
  return new CatalogError(status, code, message);
}

function requireStorage() {
  if (!getStorageConfig().enabled) {
    throw fail(
      503,
      "STORAGE_DISABLED",
      "Image storage is unavailable"
    );
  }
}

async function getDraft(
  productId,
  session,
  expectedVersion
) {
  const product = await Product
    .findById(productId)
    .session(session);

  if (!product) {
    throw fail(
      404,
      "PRODUCT_NOT_FOUND",
      "Product not found"
    );
  }

  if (expectedVersion !== undefined) {
    assertProductVersion(
      product,
      expectedVersion
    );
  } else {
    getProductVersion(product);
  }

  if (product.status !== "draft") {
    throw fail(
      409,
      "PRODUCT_DRAFT_REQUIRED",
      "Only draft products can be modified"
    );
  }

  return product;
}

function getImage(product, imageId) {
  const image = product.images.id(imageId);

  if (!image) {
    throw fail(
      404,
      "PRODUCT_IMAGE_NOT_FOUND",
      "Product image not found"
    );
  }

  return image;
}

function normalizeOrder(product) {
  product.images.forEach((image, index) => {
    image.displayOrder = index;
  });
}

async function updateImage(
  productId,
  imageId,
  input,
  expectedVersion
) {
  requireStorage();

  return withCatalogTransaction(async session => {
    const product =
      await getDraft(
        productId,
        session,
        expectedVersion
      );

    const image = getImage(product, imageId);

    if (input.altText !== undefined) {
      image.altText = input.altText;
    }

    if (input.isPrimary === true) {
      for (const item of product.images) {
        item.isPrimary =
          String(item._id) === String(imageId);
      }
    }

    await product.save({ session });

    return {
      image: image.toObject(),
      productVersion: getProductVersion(product),
      images: product.images.map(
        item => item.toObject()
      )
    };
  });
}

async function reorderImages(
  productId,
  imageIds,
  expectedVersion
) {
  requireStorage();

  return withCatalogTransaction(async session => {
    const product =
      await getDraft(
        productId,
        session,
        expectedVersion
      );

    const current = new Map(
      product.images.map(image => [
        String(image._id),
        image.toObject()
      ])
    );

    if (
      imageIds.length !== current.size ||
      new Set(imageIds).size !== imageIds.length ||
      imageIds.some(id => !current.has(id))
    ) {
      throw fail(
        409,
        "PRODUCT_IMAGE_ORDER_CONFLICT",
        "Image list changed. Reload and try again."
      );
    }

    product.images = imageIds.map(
      (id, index) => ({
        ...current.get(id),
        displayOrder: index
      })
    );

    await product.save({ session });

    return {
      productVersion: getProductVersion(product),
      images: product.images.map(
        image => image.toObject()
      )
    };
  });
}

async function removeImage(
  productId,
  imageId,
  expectedVersion
) {
  requireStorage();

  return withCatalogTransaction(async session => {
    const product =
      await getDraft(
        productId,
        session,
        expectedVersion
      );

    const image = getImage(product, imageId);

    const key = image.key;

    const expected =
      `products/${productId}/${imageId}.webp`;

    if (key !== expected) {
      throw fail(
        409,
        "INVALID_IMAGE_STORAGE_REFERENCE",
        "Image storage reference requires review"
      );
    }

    const linkedVariant = await Variant.exists({
      productId,
      imageId: image._id
    }).session(session);

    if (linkedVariant) {
      throw fail(
        409,
        "IMAGE_LINKED_TO_VARIANT",
        "Remove the image from linked variants before deleting it"
      );
    }

    const wasPrimary = image.isPrimary;

    // Persist cleanup job in the same transaction
    // as removal of the product image reference.
    const job = new Cleanup({
      productId,
      imageId,
      key
    });

    await job.save({ session });

    product.images.pull(image._id);

    if (
      product.images.length > 0 &&
      (
        wasPrimary ||
        !product.images.some(item => item.isPrimary)
      )
    ) {
      product.images.forEach((item, index) => {
        item.isPrimary = index === 0;
      });
    }

    normalizeOrder(product);

    await product.save({ session });

    return {
      imageId,
      cleanupPending: true,
      productVersion: getProductVersion(product),
      images: product.images.map(
        item => item.toObject()
      )
    };
  });
}

module.exports = {
  updateImage,
  reorderImages,
  removeImage
};
