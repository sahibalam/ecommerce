const Product = require("../models/Product");
const Variant = require("../models/ProductVariant");

const {
  validatePublishableVariants
} = require("./variantPublishingValidation");

const {
  assertProductVersion,
  getProductVersion
} = require("../utils/productVersion");
const Category = require("../models/Category");
const Collection = require("../models/Collection");

const Upload =
  require("../models/ProductImageUpload");

const Cleanup =
  require("../models/ProductImageCleanup");

const CatalogError =
  require("../utils/catalogError");

const storage =
  require("./storageService");

const {
  withCatalogTransaction
} = require("./catalogTransaction");

function conflict(code, message) {
  return new CatalogError(409, code, message);
}

function validatePublishableProduct(product) {
  if (!product) {
    throw new CatalogError(
      404,
      "PRODUCT_NOT_FOUND",
      "Product not found"
    );
  }

  if (product.status !== "draft") {
    throw conflict(
      "INVALID_PRODUCT_TRANSITION",
      "Only draft products can be published"
    );
  }

  if (!product.description?.trim()) {
    throw conflict(
      "PRODUCT_DESCRIPTION_REQUIRED",
      "Product description is required"
    );
  }

  if (!product.netQuantity?.trim()) {
    throw conflict(
      "PRODUCT_NET_QUANTITY_REQUIRED",
      "Product net quantity is required"
    );
  }

  if (
    !Number.isSafeInteger(product.sellingPrice) ||
    !Number.isSafeInteger(product.mrp) ||
    product.sellingPrice <= 0 ||
    product.sellingPrice > product.mrp
  ) {
    throw conflict(
      "PRODUCT_PRICE_INVALID",
      "Product requires valid positive pricing"
    );
  }

  if (
    product.gstRate === null ||
    product.gstRate === undefined
  ) {
    throw conflict(
      "PRODUCT_GST_REQUIRED",
      "Configure GST rate before publishing"
    );
  }

  if (
    !Array.isArray(product.images) ||
    product.images.length === 0
  ) {
    throw conflict(
      "PRODUCT_IMAGES_REQUIRED",
      "Add at least one verified product image"
    );
  }

  if (
    product.images.length > 10 ||
    product.images.filter(
      image => image.isPrimary
    ).length !== 1
  ) {
    throw conflict(
      "PRODUCT_PRIMARY_IMAGE_REQUIRED",
      "Product requires exactly one primary image"
    );
  }

  const keys = new Set();

  for (const image of product.images) {
    const expected =
      `products/${product._id}/${image._id}.webp`;

    if (
      image.key !== expected ||
      keys.has(image.key)
    ) {
      throw conflict(
        "INVALID_IMAGE_STORAGE_REFERENCE",
        "Product image reference requires review"
      );
    }

    keys.add(image.key);
  }
}

async function validateCatalog(product, session) {
  const category = await Category
    .findById(product.categoryId)
    .session(session);

  if (!category || !category.isActive) {
    throw conflict(
      "PRODUCT_CATEGORY_INACTIVE",
      "Select an active product category"
    );
  }

  if (category.parentId) {
    const parent = await Category
      .findById(category.parentId)
      .session(session);

    if (!parent || !parent.isActive || parent.parentId) {
      throw conflict(
        "PRODUCT_PARENT_CATEGORY_INACTIVE",
        "Parent category must be active and valid"
      );
    }
  }

  const ids = product.collectionIds || [];

  if (ids.length) {
    const count = await Collection.countDocuments({
      _id: { $in: ids }
    }).session(session);

    if (count !== ids.length) {
      throw conflict(
        "PRODUCT_COLLECTION_INVALID",
        "One or more collections no longer exist"
      );
    }
  }
}

async function validateImageState(product, session) {
  const unfinished = await Upload.exists({
    productId: product._id,

    $or: [
      {
        status: "pending",
        expiresAt: { $gt: new Date() }
      },
      {
        status: "processing"
      },
      {
        cleanupRequired: true
      }
    ]
  }).session(session);

  if (unfinished) {
    throw conflict(
      "PRODUCT_HAS_ACTIVE_UPLOADS",
      "Finish or recover image uploads before publishing"
    );
  }

  const keys = product.images.map(
    image => image.key
  );

  const pendingDeletion = await Cleanup.exists({
    key: { $in: keys },
    status: "pending"
  }).session(session);

  if (pendingDeletion) {
    throw conflict(
      "PRODUCT_IMAGE_CLEANUP_PENDING",
      "Product image cleanup requires review"
    );
  }
}

function fingerprint(product) {
  return JSON.stringify({
    version: product.__v,
    updatedAt: product.updatedAt,
    categoryId: String(product.categoryId),
    collectionIds: product.collectionIds.map(String),

    images: product.images.map(image => ({
      id: String(image._id),
      key: image.key,
      isPrimary: image.isPrimary,
      displayOrder: image.displayOrder,
      altText: image.altText
    }))
  });
}

async function getValidatedProduct(
  id,
  session,
  expectedVersion
) {
  const product = await Product
    .findById(id)
    .select("+costPrice")
    .session(session);

  if (product) {
    if (expectedVersion !== undefined) {
      assertProductVersion(
        product,
        expectedVersion
      );
    } else {
      getProductVersion(product);
    }
  }

  validatePublishableProduct(product);

  if (product.productType === "variable") {
    const variants = await Variant.find({
      productId: product._id
    }).session(session);

    validatePublishableVariants(product, variants);
  }

  await validateCatalog(product, session);
  await validateImageState(product, session);

  return product;
}

async function publish(id, expectedVersion) {
  // Phase 1: Capture a consistent validated snapshot.
  const snapshot = await withCatalogTransaction(
    async session => {
      const product =
        await getValidatedProduct(
        id,
        session,
        expectedVersion
      );

      return {
        fingerprint: fingerprint(product),
        keys: product.images.map(
          image => image.key
        )
      };
    }
  );

  // Phase 2: Verify S3 outside database transactions.
  await Promise.all(
    snapshot.keys.map(
      key => storage.verifyPermanentImage(key)
    )
  );

  // Phase 3: Revalidate before committing publication.
  return withCatalogTransaction(async session => {
    const product =
      await getValidatedProduct(
        id,
        session,
        expectedVersion
      );

    if (
      fingerprint(product) !== snapshot.fingerprint
    ) {
      throw conflict(
        "PRODUCT_PUBLISH_CONFLICT",
        "Product changed during verification. Reload and try again."
      );
    }

    product.status = "published";

    // Preserve first publication timestamp.
    product.publishedAt =
      product.publishedAt || new Date();

    await product.save({ session });

    return product.toObject();
  });
}

module.exports = {
  validatePublishableProduct,
  fingerprint,
  publish
};
