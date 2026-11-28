const {
  bumpProductVersion
} = require("./productVersionService");

const crypto = require("node:crypto");

const Product = require("../models/Product");
const Variant = require("../models/ProductVariant");
const Movement = require("../models/InventoryMovement");
const Reservation = require("../models/InventoryReservation");
const CatalogError = require("../utils/catalogError");

const {
  withCatalogTransaction
} = require("./catalogTransaction");

const {
  assertProductVersion
} = require("../utils/productVersion");

const {
  assertSkuAvailable
} = require("./skuService");

const {
  calculateMovement
} = require("./inventoryCalculation");

const {
  variantCreate,
  variantUpdate
} = require("../validators/variantValidation");

function fail(status, code, message) {
  throw new CatalogError(status, code, message);
}

function parse(schema, input) {
  const result = schema.safeParse(input);

  if (!result.success) {
    fail(400, "INVALID_VARIANT_INPUT", "Invalid variant input");
  }

  return result.data;
}

async function getProduct(id, session, expectedVersion) {
  const product = await Product.findById(id)
    .select("+costPrice")
    .session(session);

  if (!product) {
    fail(404, "PRODUCT_NOT_FOUND", "Product not found");
  }

  assertProductVersion(product, expectedVersion);

  if (product.status !== "draft") {
    fail(
      409,
      "PRODUCT_DRAFT_REQUIRED",
      "Product must be a draft"
    );
  }

  return product;
}

async function getVariant(productId, variantId, session) {
  const variant = await Variant.findOne({
    _id: variantId,
    productId
  }).select("+costPrice").session(session);

  if (!variant) {
    fail(404, "VARIANT_NOT_FOUND", "Variant not found");
  }

  return variant;
}

function validateImage(product, imageId) {
  if (
    imageId &&
    !product.images.some(image =>
      String(image._id) === String(imageId)
    )
  ) {
    fail(
      400,
      "INVALID_VARIANT_IMAGE",
      "Image must belong to this product"
    );
  }
}

function optionNames(options) {
  return options.map(option =>
    option.name.normalize("NFKC")
      .trim().toLowerCase()
  ).sort().join("\u0000");
}

async function validateCombination(
  variant,
  session
) {
  await variant.validate();

  const duplicate = await Variant.exists({
    productId: variant.productId,
    combinationKey: variant.combinationKey,
    _id: { $ne: variant._id }
  }).session(session);

  if (duplicate) {
    fail(
      409,
      "VARIANT_COMBINATION_EXISTS",
      "Variant combination already exists"
    );
  }

  const other = await Variant.findOne({
    productId: variant.productId,
    _id: { $ne: variant._id }
  }).session(session);

  if (
    other &&
    optionNames(other.options) !==
      optionNames(variant.options)
  ) {
    fail(
      409,
      "VARIANT_OPTIONS_MISMATCH",
      "All variants must use the same option names"
    );
  }
}

async function bumpProduct(product, session) {
  return bumpProductVersion(product, session);
}

async function list(productId) {
  const product = await Product.findById(productId)
    .select("productType __v")
    .lean();

  if (!product) {
    fail(404, "PRODUCT_NOT_FOUND", "Product not found");
  }

  const items = await Variant.find({ productId })
    .select("+costPrice")
    .sort({ displayOrder: 1, _id: 1 })
    .lean();

  const latest = await Product.findById(productId)
    .select("__v")
    .lean();

  if (!latest || latest.__v !== product.__v) {
    fail(
      409,
      "PRODUCT_UPDATE_CONFLICT",
      "Product changed. Reload and retry"
    );
  }

  return {
    productType: product.productType || "simple",
    productVersion: product.__v,
    items
  };
}

async function convertToVariable(
  productId,
  expectedVersion
) {
  return withCatalogTransaction(async session => {
    const product = await getProduct(
      productId, session, expectedVersion
    );

    if (
      product.productType === "variable" ||
      product.publishedAt ||
      product.stockQuantity !== 0 ||
      product.reservedQuantity !== 0 ||
      !product.trackInventory ||
      product.allowBackorders
    ) {
      fail(
        409,
        "PRODUCT_CONVERSION_NOT_ALLOWED",
        "Only never-published, zero-stock tracked products without backorders can be converted"
      );
    }

    if (
      await Movement.exists({ productId }).session(session) ||
      await Reservation.exists({ productId }).session(session)
    ) {
      fail(
        409,
        "PRODUCT_HAS_INVENTORY_HISTORY",
        "Product already has inventory history"
      );
    }

    product.productType = "variable";

    await product.save({ session });

    return {
      item: product.toObject(),
      productVersion: product.__v
    };
  });
}

async function create(
  productId,
  input,
  expectedVersion,
  adminId
) {
  const data = parse(variantCreate, input);
  const { openingStock = 0, ...fields } = data;

  const operationId = crypto.randomUUID();

  return withCatalogTransaction(async session => {
    const product = await getProduct(
      productId, session, expectedVersion
    );

    if (product.productType !== "variable") {
      fail(
        409,
        "VARIABLE_PRODUCT_REQUIRED",
        "Convert product to variable first"
      );
    }

    const count = await Variant.countDocuments({
      productId
    }).session(session);

    if (count >= 100) {
      fail(
        409,
        "VARIANT_LIMIT_REACHED",
        "Maximum 100 variants per product"
      );
    }

    await assertSkuAvailable(fields.sku, session);

    validateImage(product, fields.imageId);

    const variant = new Variant({
      ...fields,
      productId,
      stockQuantity: openingStock
    });

    await validateCombination(variant, session);

    await variant.save({ session });

    if (openingStock > 0) {
      const transition = calculateMovement(
        { stockQuantity: 0, reservedQuantity: 0 },
        "opening",
        openingStock
      );

      await Movement.create([{
        ...transition,
        productId,
        variantId: variant._id,
        sku: variant.sku,
        type: "opening",
        reason: "Variant opening stock",
        operationId,
        adminId
      }], { session });
    }

    const productVersion =
      await bumpProduct(product, session);

    return {
      item: variant.toObject(),
      productVersion
    };
  });
}

async function update(
  productId,
  variantId,
  input,
  expectedVersion
) {
  const data = parse(variantUpdate, input);

  return withCatalogTransaction(async session => {
    const product = await getProduct(
      productId, session, expectedVersion
    );

    const variant = await getVariant(
      productId, variantId, session
    );

    if (product.productType !== "variable") {
      fail(409, "VARIABLE_PRODUCT_REQUIRED", "Variable product required");
    }

    if (data.sku !== undefined) {
      await assertSkuAvailable(data.sku, session, {
        variantId: variant._id
      });
    }

    if (data.isActive === false && variant.reservedQuantity > 0) {
      fail(
        409,
        "VARIANT_HAS_RESERVATIONS",
        "Release reservations before deactivation"
      );
    }

    variant.set(data);

    validateImage(product, variant.imageId);

    await validateCombination(variant, session);

    await variant.save({ session });

    const productVersion =
      await bumpProduct(product, session);

    return {
      item: variant.toObject(),
      productVersion
    };
  });
}

async function remove(
  productId,
  variantId,
  expectedVersion
) {
  return withCatalogTransaction(async session => {
    const product = await getProduct(
      productId, session, expectedVersion
    );

    const variant = await getVariant(
      productId, variantId, session
    );

    if (
      product.publishedAt ||
      variant.stockQuantity !== 0 ||
      variant.reservedQuantity !== 0 ||
      await Movement.exists({ variantId }).session(session) ||
      await Reservation.exists({ variantId }).session(session)
    ) {
      fail(
        409,
        "VARIANT_DELETE_NOT_ALLOWED",
        "Deactivate variants with stock or history instead"
      );
    }

    await Variant.deleteOne({
      _id: variantId,
      productId
    }, { session });

    const productVersion =
      await bumpProduct(product, session);

    return {
      id: variantId,
      productVersion
    };
  });
}

module.exports = {
  list,
  convertToVariable,
  create,
  update,
  remove
};
