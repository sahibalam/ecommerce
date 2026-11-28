const mongoose = require("mongoose");
const {
  buildVariantPresentationStages
} = require("./productVariantPresentation");

const Product = require("../models/Product");
const Variant = require("../models/ProductVariant");
const InventoryMovement = require("../models/InventoryMovement");
const InventoryReservation = require("../models/InventoryReservation");
const { recordMovement } = require("./inventoryService");
const { calculateMovement } = require("./inventoryCalculation");
const { assertSkuAvailable } = require("./skuService");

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

async function list(options) {
  const filter = {};

  if (options.status !== "all") {
    filter.status = options.status;
  }

  if (options.categoryId) {
    filter.categoryId =
      new mongoose.Types.ObjectId(options.categoryId);
  }

  if (options.collectionId) {
    filter.collectionIds =
      new mongoose.Types.ObjectId(options.collectionId);
  }

  if (options.featured !== undefined) {
    filter.isFeatured = options.featured === "true";
  }

  const pipeline = [
    { $match: filter },
    ...buildVariantPresentationStages()
  ];

  if (options.search) {
    const expression = new RegExp(
      escapeRegex(options.search), "i"
    );

    pipeline.push({
      $match: {
        $or: [
          { name: expression },
          { sku: expression },
          { slug: expression },
          { brandName: expression },
          { "_listingVariants.sku": expression }
        ]
      }
    });
  }

  const direction = options.sortOrder === "asc" ? 1 : -1;

  const sortField =
    options.sortBy === "sellingPrice"
      ? "_effectivePrice"
      : options.sortBy === "stockQuantity"
        ? "_effectiveStock"
        : options.sortBy;

  pipeline.push({
    $facet: {
      items: [
        { $sort: { [sortField]: direction, _id: direction } },
        { $skip: (options.page - 1) * options.limit },
        { $limit: options.limit },
        {
          $project: {
            costPrice: 0,
            description: 0,
            ingredients: 0,
            howToUse: 0,
            safetyInstructions: 0,
            _listingVariants: 0,
            _activeVariants: 0,
            _effectivePrice: 0,
            _effectiveStock: 0
          }
        }
      ],
      total: [{ $count: "count" }]
    }
  });

  const [rows, countRows] = await Promise.all([
    Product.aggregate(pipeline),
    Product.aggregate([
      {
        $group: {
          _id: "$status",
          count: { $sum: 1 }
        }
      }
    ])
  ]);

  const items = rows[0]?.items || [];
  const total = rows[0]?.total[0]?.count || 0;

  await Product.populate(items, [
    { path: "categoryId", select: "name slug isActive" },
    { path: "collectionIds", select: "name slug isActive" }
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
    // Storage failure must not break listing.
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
  const rows = await Product.aggregate([
    {
      $match: {
        _id: new mongoose.Types.ObjectId(id)
      }
    },
    ...buildVariantPresentationStages(),
    {
      $project: {
        _listingVariants: 0,
        _activeVariants: 0,
        _effectivePrice: 0,
        _effectiveStock: 0
      }
    }
  ]);

  const item = rows[0];

  if (!item) throw notFound();

  await Product.populate(item, [
    { path: "categoryId", select: "name slug isActive" },
    { path: "collectionIds", select: "name slug isActive" }
  ]);

  return item;
}

async function create(input, adminId = null) {
  return withCatalogTransaction(async session => {
    await assertSkuAvailable(input.sku, session);

    const document = new Product({
      ...input,
      slug: input.slug || generateSlug(input.name),
      status: "draft"
    });

    await validateReferences(document, session);

    await document.save({ session });

    if (document.stockQuantity > 0) {
      const transition = calculateMovement(
        { stockQuantity: 0, reservedQuantity: 0 },
        "opening",
        document.stockQuantity
      );

      await recordMovement({
        product: document,
        transition,
        type: "opening",
        reason: "Product opening stock",
        adminId,
        session
      });
    }

    return document.toObject();
  });
}

async function update(id, input, expectedVersion, adminId = null) {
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

    if (input.sku !== undefined) {
      await assertSkuAvailable(input.sku, session, {
        productId: document._id
      });
    }

    if (
      document.productType === "variable" &&
      (
        (input.stockQuantity !== undefined &&
          input.stockQuantity !== 0) ||
        input.trackInventory === false ||
        input.allowBackorders === true
      )
    ) {
      throw conflict(
        "VARIANT_INVENTORY_REQUIRED",
        "Manage stock through product variants"
      );
    }

    let inventoryTransition = null;

    if (
      input.trackInventory === false &&
      document.reservedQuantity > 0
    ) {
      throw conflict(
        "PRODUCT_HAS_RESERVATIONS",
        "Release reservations before disabling inventory tracking"
      );
    }

    if (
      document.productType !== "variable" &&
      input.stockQuantity !== undefined &&
      input.stockQuantity !== document.stockQuantity
    ) {
      inventoryTransition = calculateMovement(
        document,
        "adjustment",
        input.stockQuantity - document.stockQuantity
      );
    }

    document.set(input);

    await validateReferences(document, session);

    await document.save({ session });

    if (inventoryTransition) {
      await recordMovement({
        product: document,
        transition: inventoryTransition,
        type: "adjustment",
        reason: "Stock updated through product editor",
        adminId,
        session
      });
    }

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

    if (
      document.productType === "variable" ||
      await Variant.exists({ productId: id }).session(session)
    ) {
      throw conflict(
        "PRODUCT_HAS_VARIANTS",
        "Variable products cannot be deleted"
      );
    }

    if (
      document.stockQuantity > 0 ||
      document.reservedQuantity > 0 ||
      await InventoryMovement.exists({ productId: id }).session(session) ||
      await InventoryReservation.exists({ productId: id }).session(session)
    ) {
      throw conflict(
        "PRODUCT_HAS_INVENTORY_HISTORY",
        "Products with stock or inventory history cannot be deleted"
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

      if (
        document.reservedQuantity > 0 ||
        await InventoryReservation.exists({
          productId: id,
          status: "active"
        }).session(session)
      ) {
        throw conflict(
          "PRODUCT_HAS_RESERVATIONS",
          "Release active reservations before archiving"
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
