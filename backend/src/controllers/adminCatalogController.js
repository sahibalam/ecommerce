const service = require("../services/catalogService");

const validation = require(
  "../validators/catalogValidation"
);

const CatalogError = require("../utils/catalogError");

function handleError(error, res) {
  if (error instanceof CatalogError) {
    return res.status(error.statusCode).json({
      success: false,
      code: error.code,
      message: error.message
    });
  }

  if (error.code === 11000) {
    return res.status(409).json({
      success: false,
      code: "CATALOG_SLUG_EXISTS",
      message: "This slug is already in use"
    });
  }

  if (
    error.name === "ValidationError" ||
    error.name === "CastError"
  ) {
    return res.status(400).json({
      success: false,
      code: "INVALID_CATALOG_INPUT",
      message: "Invalid catalog data"
    });
  }

  console.error("Catalog operation failed:", {
    category: error.name
  });

  const unavailable = [
    "MongoNetworkError",
    "MongoNetworkTimeoutError",
    "MongoServerSelectionError",
    "MongooseServerSelectionError"
  ].includes(error.name);

  return res.status(unavailable ? 503 : 500).json({
    success: false,

    code: unavailable
      ? "CATALOG_UNAVAILABLE"
      : "CATALOG_OPERATION_FAILED",

    message: unavailable
      ? "Catalog temporarily unavailable"
      : "Unable to complete catalog operation"
  });
}

function createController(type) {
  const category = type === "categories";

  const schemas = {
    create: category
      ? validation.categoryCreate
      : validation.collectionCreate,

    update: category
      ? validation.categoryUpdate
      : validation.collectionUpdate,

    query: category
      ? validation.categoryQuery
      : validation.collectionQuery
  };

  function handler(operation) {
    return async (req, res) => {
      try {
        return await operation(req, res);
      } catch (error) {
        return handleError(error, res);
      }
    };
  }

  return {
    list: handler(async (req, res) => {
      const options = validation.parse(
        schemas.query,
        req.query
      );

      const data = await service.list(type, options);

      return res.status(200).json({
        success: true,
        data
      });
    }),

    get: handler(async (req, res) => {
      const id = validation.parse(
        validation.objectId,
        req.params.id
      );

      const item = await service.getById(type, id);

      return res.status(200).json({
        success: true,
        data: { item }
      });
    }),

    create: handler(async (req, res) => {
      const input = validation.parse(
        schemas.create,
        req.body
      );

      const item = await service.create(type, input);

      return res.status(201).json({
        success: true,
        data: { item }
      });
    }),

    update: handler(async (req, res) => {
      const id = validation.parse(
        validation.objectId,
        req.params.id
      );

      const input = validation.parse(
        schemas.update,
        req.body
      );

      const item = await service.update(
        type,
        id,
        input
      );

      return res.status(200).json({
        success: true,
        data: { item }
      });
    }),

    remove: handler(async (req, res) => {
      const id = validation.parse(
        validation.objectId,
        req.params.id
      );

      const data = await service.remove(type, id);

      return res.status(200).json({
        success: true,
        data
      });
    })
  };
}

module.exports = createController;
