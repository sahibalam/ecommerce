const {
  bumpProductVersion
} = require("./productVersionService");

const crypto = require("node:crypto");

const Product = require("../models/Product");
const Variant = require("../models/ProductVariant");
const Movement = require("../models/InventoryMovement");

const CatalogError = require("../utils/catalogError");

const {
  withCatalogTransaction
} = require("./catalogTransaction");

const {
  assertProductVersion,
  isValidProductVersion
} = require("../utils/productVersion");

const {
  calculateMovement,
  getAvailableStock
} = require("./inventoryCalculation");

const {
  objectId,
  stockAdjustment
} = require("../validators/variantValidation");

function fail(status, code, message) {
  throw new CatalogError(status, code, message);
}

function sameId(a, b) {
  return String(a ?? "") === String(b ?? "");
}

async function recordMovement({
  product,
  variant = null,
  transition,
  type,
  reason,
  operationId = crypto.randomUUID(),
  adminId = null,
  session
}) {
  if (!session?.inTransaction()) {
    throw new Error(
      "Inventory movement requires an active transaction"
    );
  }

  const [movement] = await Movement.create([{
    productId: product._id,
    variantId: variant?._id ?? null,
    sku: variant?.sku ?? product.sku,
    type,
    stockBefore: transition.stockBefore,
    stockAfter: transition.stockAfter,
    reservedBefore: transition.reservedBefore,
    reservedAfter: transition.reservedAfter,
    reason,
    operationId,
    adminId
  }], { session });

  return movement;
}

function assertSameOperation(
  movement,
  productId,
  input,
  adminId
) {
  const matches =
    sameId(movement.productId, productId) &&
    sameId(movement.variantId, input.variantId) &&
    sameId(movement.adminId, adminId) &&
    movement.type === input.type &&
    movement.reason === input.reason &&
    movement.stockAfter - movement.stockBefore ===
      input.quantity;

  if (!matches) {
    fail(
      409,
      "INVENTORY_OPERATION_CONFLICT",
      "Operation ID was already used for another adjustment"
    );
  }
}

async function adjust(
  productId,
  input,
  expectedVersion,
  adminId
) {
  const parsed = stockAdjustment.safeParse(input);

  if (!parsed.success) {
    fail(
      400,
      "INVALID_STOCK_ADJUSTMENT",
      "Invalid stock adjustment"
    );
  }

  if (
    !objectId.safeParse(String(productId)).success ||
    !objectId.safeParse(String(adminId)).success
  ) {
    fail(
      400,
      "INVALID_INVENTORY_REFERENCE",
      "Invalid inventory reference"
    );
  }

  if (expectedVersion == null) {
    fail(
      428,
      "PRODUCT_VERSION_REQUIRED",
      "Product version is required"
    );
  }

  if (!isValidProductVersion(expectedVersion)) {
    fail(
      400,
      "INVALID_PRODUCT_VERSION",
      "Invalid product version"
    );
  }

  const data = parsed.data;

  return withCatalogTransaction(async session => {
    const product = await Product.findById(productId)
      .select("+costPrice")
      .session(session);

    if (!product) {
      fail(404, "PRODUCT_NOT_FOUND", "Product not found");
    }

    const previous = await Movement.findOne({
      operationId: data.operationId
    }).session(session);

    if (previous) {
      assertSameOperation(
        previous, productId, data, adminId
      );

      return {
        movement: previous.toObject(),
        productVersion: product.__v,
        alreadyApplied: true,
        reloadRequired: true
      };
    }

    assertProductVersion(product, expectedVersion);

    if (product.status === "archived") {
      fail(
        409,
        "PRODUCT_ARCHIVED",
        "Archived inventory cannot be adjusted"
      );
    }

    if (!product.trackInventory) {
      fail(
        409,
        "INVENTORY_TRACKING_DISABLED",
        "Enable inventory tracking first"
      );
    }

    let variant = null;

    if (product.productType === "variable") {
      if (!data.variantId) {
        fail(
          400,
          "VARIANT_REQUIRED",
          "Select a variant"
        );
      }

      variant = await Variant.findOne({
        _id: data.variantId,
        productId
      }).session(session);

      if (!variant) {
        fail(
          404,
          "VARIANT_NOT_FOUND",
          "Variant not found"
        );
      }
    } else if (data.variantId) {
      fail(
        400,
        "UNEXPECTED_VARIANT",
        "Simple product has no variants"
      );
    }

    const target = variant || product;

    const transition = calculateMovement(
      target,
      data.type,
      data.quantity
    );

    target.stockQuantity = transition.stockAfter;
    target.reservedQuantity = transition.reservedAfter;

    if (variant) {
      await variant.save({ session });
      await bumpProductVersion(product, session);
    } else {
      await product.save({ session });
    }

    const movement = await recordMovement({
      product,
      variant,
      transition,
      type: data.type,
      reason: data.reason,
      operationId: data.operationId,
      adminId,
      session
    });

    return {
      movement: movement.toObject(),
      stockQuantity: target.stockQuantity,
      reservedQuantity: target.reservedQuantity,
      availableQuantity: getAvailableStock(
        target.stockQuantity,
        target.reservedQuantity
      ),
      productVersion: product.__v,
      alreadyApplied: false
    };
  });
}

async function listMovements(
  productId,
  { page = 1, limit = 20, variantId } = {}
) {
  if (
    !objectId.safeParse(String(productId)).success ||
    !Number.isSafeInteger(page) ||
    page < 1 || page > 10000 ||
    !Number.isSafeInteger(limit) ||
    limit < 1 || limit > 100 ||
    (
      variantId != null &&
      !objectId.safeParse(String(variantId)).success
    )
  ) {
    fail(
      400,
      "INVALID_INVENTORY_QUERY",
      "Invalid inventory query"
    );
  }

  if (!await Product.exists({ _id: productId })) {
    fail(404, "PRODUCT_NOT_FOUND", "Product not found");
  }

  const filter = { productId };

  if (variantId != null) {
    filter.variantId = variantId;
  }

  const [items, total] = await Promise.all([
    Movement.find(filter)
      .sort({ createdAt: -1, _id: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .lean(),

    Movement.countDocuments(filter)
  ]);

  return {
    items,
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit)
    }
  };
}

module.exports = {
  adjust,
  listMovements,
  recordMovement,
  assertSameOperation
};
