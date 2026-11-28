const Product = require("../models/Product");

const {
  buildProductCounts,
  attachProductThumbnails
} = require("./productListPresentation");

const {
  createPreviewUrl
} = require("./storageService");

const {
  getStorageConfig
} = require("../config/storage");
const ProductImageUpload =
  require("../models/ProductImageUpload");
const ProductImageCleanup = require("../models/ProductImageCleanup");
const Category = require("../models/Category");
const Collection = require("../models/Collection");

const CatalogError = require("../utils/catalogError");
const { generateSlug } = require("../validators/productValidation");
const { withCatalogTransaction } = require("./catalogTransaction");

const {
  assertProductVersion,
  getProductVersion
} = require("../utils/productVersion");

// Temporary compatibility during coordinated
// backend and frontend version integration.
function validateExpectedVersion(
  document,
  expectedVersion
) {
  if (expectedVersion !== undefined) {
    return assertProductVersion(
      document,
      expectedVersion
    );
  }

  return getProductVersion(document);
}

function notFound() {
  return new CatalogError(
    404,
    "PRODUCT_NOT_FOUND",
    "Product not found"
  );
}

function conflict(code, message) {
  return new CatalogError(409, code, message);
}

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

async function validateReferences(document, session) {
  const category = await Category
    .findById(document.categoryId)
    .session(session);

  if (!category) {
    throw new CatalogError(
      404,
      "PRODUCT_CATEGORY_NOT_FOUND",
      "Selected category does not exist"
    );
  }

  const ids = document.collectionIds || [];

  if (ids.length) {
    const count = await Collection.countDocuments({
      _id: { $in: ids }
    }).session(session);

    if (count !== ids.length) {
      throw new CatalogError(
        404,
        "PRODUCT_COLLECTION_NOT_FOUND",
        "One or more selected collections do not exist"
      );
    }
  }
}

function populateReferences(query) {
  return query
    .populate("categoryId", "name slug isActive")
    .populate("collectionIds", "name slug isActive");
}

async function list(options) {
  const filter = {};

  if (options.status !== "all") {
    filter.status = options.status;
  }

  if (options.categoryId) {
    filter.categoryId = options.categoryId;
  }

  if (options.collectionId) {
    filter.collectionIds = options.collectionId;
  }

  if (options.featured !== undefined) {
    filter.isFeatured = options.featured === "true";
  }

  if (options.search) {
    const expression = new RegExp(
      escapeRegex(options.search),
      "i"
    );

    filter.$or = [
      { name: expression },
      { sku: expression },
      { slug: expression },
      { brandName: expression }
    ];
  }

  const direction = options.sortOrder === "asc" ? 1 : -1;

  const query = populateReferences(
    Product.find(filter)
      .select("-description -ingredients -howToUse -safetyInstructions")
      .sort({
        [options.sortBy]: direction,
        _id: direction
      })
      .skip((options.page - 1) * options.limit)
      .limit(options.limit)
  );

  const [items, total, countRows] = await Promise.all([
    query.lean(),
    Product.countDocuments(filter),
    Product.aggregate([
      {
        $group: {
          _id: "$status",
          count: { $sum: 1 }
        }
      }
    ])
  ]);

  let presentedItems = items.map(item => ({
    ...item,
    thumbnail: null
  }));

  try {
    const storage = getStorageConfig();

    if (storage.enabled) {
      presentedItems = await attachProductThumbnails(
        items,
        createPreviewUrl,
        storage.previewExpirySeconds
      );
    }
  } catch {
    // Listing remains available if storage is unavailable.
  }

  return {
    items: presentedItems,
    counts: buildProductCounts(countRows),
    pagination: {
      page: options.page,
      limit: options.limit,
      total,
      totalPages: Math.ceil(total / options.limit)
    }
  };
}

async function getById(id) {
  const item = await populateReferences(
    Product.findById(id).select("+costPrice")
  ).lean();

  if (!item) throw notFound();

  return item;
}

async function create(input) {
  return withCatalogTransaction(async session => {
    const document = new Product({
      ...input,
      slug: input.slug || generateSlug(input.name),
      status: "draft"
    });

    await validateReferences(document, session);

    await document.save({ session });

    return document.toObject();
  });
}

async function update(id, input, expectedVersion) {
  return withCatalogTransaction(async session => {
    const document = await Product
      .findById(id)
      .select("+costPrice")
      .session(session);

    if (!document) throw notFound();

    validateExpectedVersion(
      document,
      expectedVersion
    );

    if (document.status === "archived") {
      throw conflict(
        "PRODUCT_ARCHIVED",
        "Archived products cannot be edited"
      );
    }

    if (document.status === "published") {
      throw conflict(
        "PRODUCT_UNPUBLISH_REQUIRED",
        "Unpublish this product before editing"
      );
    }

    document.set(input);

    await validateReferences(document, session);

    await document.save({ session });

    return document.toObject();
  });
}

async function remove(id, expectedVersion) {
  return withCatalogTransaction(async session => {
    const document = await Product
      .findById(id)
      .session(session);

    if (!document) throw notFound();

    const currentVersion =
      validateExpectedVersion(
        document,
        expectedVersion
      );

    if (
      document.status !== "draft" ||
      document.publishedAt ||
      document.images.length > 0
    ) {
      throw conflict(
        "PRODUCT_DELETE_NOT_ALLOWED",
        "Only never-published drafts without images can be deleted"
      );
    }

    const activeUploads =
      await ProductImageUpload.exists({
        productId: id,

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

    if (activeUploads) {
      throw conflict(
        "PRODUCT_HAS_ACTIVE_UPLOADS",
        "Product has unfinished image uploads"
      );
    }

    const pendingCleanup = await ProductImageCleanup.exists({
      productId: id,
      status: "pending"
    }).session(session);

    if (pendingCleanup) {
      throw conflict(
        "PRODUCT_IMAGE_CLEANUP_PENDING",
        "Product has unfinished image cleanup"
      );
    }

    const deletion = await Product.deleteOne(
      {
        _id: id,
        __v: currentVersion
      },
      { session }
    );

    if (deletion.deletedCount !== 1) {
      throw conflict(
        "PRODUCT_UPDATE_CONFLICT",
        "Product changed before deletion. Reload and review."
      );
    }

    return { id };
  });
}

const publishing = require("./productPublishingService");

async function changeStatus(
  id,
  action,
  expectedVersion
) {
  if (action === "publish") {
    return publishing.publish(id, expectedVersion);
  }

  return withCatalogTransaction(async session => {
    const document = await Product
      .findById(id)
      .select("+costPrice")
      .session(session);

    if (!document) throw notFound();

    validateExpectedVersion(
      document,
      expectedVersion
    );

    if (action === "unpublish") {
      if (document.status !== "published") {
        throw conflict(
          "INVALID_PRODUCT_TRANSITION",
          "Only published products can be unpublished"
        );
      }

      document.status = "draft";
    } else if (action === "archive") {
      if (document.status === "archived") {
        throw conflict(
          "PRODUCT_ARCHIVED",
          "Product is already archived"
        );
      }

      document.status = "archived";
    } else {
      throw new CatalogError(
        400,
        "INVALID_PRODUCT_ACTION",
        "Invalid product action"
      );
    }

    // Preserve publishedAt to retain publishing history.
    await document.save({ session });

    return document.toObject();
  });
}

module.exports = {
  list,
  getById,
  create,
  update,
  remove,
  changeStatus
};
