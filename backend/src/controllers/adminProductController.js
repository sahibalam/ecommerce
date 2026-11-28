const service = require("../services/productService");
const validation = require("../validators/productValidation");
const CatalogError = require("../utils/catalogError");

const {
  readOptionalProductVersion,
  getVersionConflictDetails
} = require("../utils/productVersion");

function handleError(error, res) {
  if (error instanceof CatalogError) {
    return res.status(error.statusCode).json({
      success: false,
      code: error.code,
      message: error.message,
      ...getVersionConflictDetails(error)
    });
  }

  if (
    error.code === 11000 &&
    error.keyPattern?.combinationKey
  ) {
    return res.status(409).json({
      success: false,
      code: "VARIANT_COMBINATION_EXISTS",
      message: "Variant combination already exists"
    });
  }

  if (error.code === 11000) {
    const sku = Boolean(
      error.keyPattern?.sku ||
      error.keyValue?.sku
    );

    return res.status(409).json({
      success: false,
      code: sku
        ? "PRODUCT_SKU_EXISTS"
        : "PRODUCT_SLUG_EXISTS",
      message: sku
        ? "This SKU is already in use"
        : "This product slug is already in use"
    });
  }

  if (
    error.name === "ValidationError" ||
    error.name === "CastError"
  ) {
    return res.status(400).json({
      success: false,
      code: "INVALID_PRODUCT_INPUT",
      message: "Invalid product data"
    });
  }

  if (error.name === "VersionError") {
    return res.status(409).json({
      success: false,
      code: "PRODUCT_UPDATE_CONFLICT",
      message: "Product changed. Reload and try again."
    });
  }

  const unavailable = [
    "MongoNetworkError",
    "MongoNetworkTimeoutError",
    "MongoServerSelectionError",
    "MongooseServerSelectionError"
  ].includes(error.name);

  console.error("Product operation failed:", {
    category: error.name
  });

  return res.status(unavailable ? 503 : 500).json({
    success: false,
    code: unavailable
      ? "PRODUCT_UNAVAILABLE"
      : "PRODUCT_OPERATION_FAILED",
    message: unavailable
      ? "Product service temporarily unavailable"
      : "Unable to complete product operation"
  });
}

function handler(operation) {
  return async (req, res) => {
    res.set("Cache-Control", "no-store");

    try {
      return await operation(req, res);
    } catch (error) {
      return handleError(error, res);
    }
  };
}

function getId(req) {
  return validation.parse(
    validation.objectId,
    req.params.id
  );
}

function statusHandler(action) {
  return handler(async (req, res) => {
    const id = getId(req);

    validation.parse(
      validation.emptyBody,
      req.body ?? {}
    );

    const item = await service.changeStatus(
      id,
      action,
      readOptionalProductVersion(req)
    );

    return res.status(200).json({
      success: true,
      data: { item }
    });
  });
}

module.exports = {
  handler,
  list: handler(async (req, res) => {
    const options = validation.parse(
      validation.productQuery,
      req.query
    );

    const data = await service.list(options);

    return res.status(200).json({
      success: true,
      data
    });
  }),

  get: handler(async (req, res) => {
    const item = await service.getById(getId(req));

    return res.status(200).json({
      success: true,
      data: { item }
    });
  }),

  create: handler(async (req, res) => {
    const input = validation.parse(
      validation.productCreate,
      req.body
    );

    const item = await service.create(
      input,
      req.admin.id ?? req.admin._id
    );

    return res.status(201).json({
      success: true,
      data: { item }
    });
  }),

  update: handler(async (req, res) => {
    const id = getId(req);

    const input = validation.parse(
      validation.productUpdate,
      req.body
    );

    const item = await service.update(
      id,
      input,
      readOptionalProductVersion(req),
      req.admin.id ?? req.admin._id
    );

    return res.status(200).json({
      success: true,
      data: { item }
    });
  }),

  remove: handler(async (req, res) => {
    const id = getId(req);

    validation.parse(
      validation.emptyBody,
      req.body ?? {}
    );

    const data = await service.remove(
      id,
      readOptionalProductVersion(req)
    );

    return res.status(200).json({
      success: true,
      data
    });
  }),

  publish: statusHandler("publish"),
  unpublish: statusHandler("unpublish"),
  archive: statusHandler("archive")
};
