const service =
  require("../services/productImageManagementService");

const validation =
  require("../validators/imageManagementValidation");

const CatalogError = require("../utils/catalogError");

const {
  readOptionalProductVersion,
  getVersionConflictDetails
} = require("../utils/productVersion");

function handler(operation) {
  return async (req, res) => {
    res.set("Cache-Control", "no-store");

    try {
      const productId = validation.parse(
        validation.objectId,
        req.params.id
      );

      const data = await operation(req, productId);

      return res.status(200).json({
        success: true,
        data
      });
    } catch (error) {
      if (error instanceof CatalogError) {
        return res.status(error.statusCode).json({
          success: false,
          code: error.code,
          message: error.message,
          ...getVersionConflictDetails(error)
        });
      }

      if (error.name === "VersionError") {
        return res.status(409).json({
          success: false,
          code: "IMAGE_UPDATE_CONFLICT",
          message: "Product changed. Reload and try again."
        });
      }

      console.error(
        "Image management failed:",
        error.name
      );

      return res.status(503).json({
        success: false,
        code: "IMAGE_OPERATION_UNAVAILABLE",
        message: "Unable to complete image operation"
      });
    }
  };
}

module.exports = {
  updateImage: handler(async (req, productId) => {
    const imageId = validation.parse(
      validation.objectId,
      req.params.imageId
    );

    const input = validation.parse(
      validation.updateImage,
      req.body
    );

    return service.updateImage(
      productId,
      imageId,
      input,
      readOptionalProductVersion(req)
    );
  }),

  reorderImages: handler(async (req, productId) => {
    const input = validation.parse(
      validation.reorderImages,
      req.body
    );

    return service.reorderImages(
      productId,
      input.imageIds,
      readOptionalProductVersion(req)
    );
  }),

  removeImage: handler(async (req, productId) => {
    const imageId = validation.parse(
      validation.objectId,
      req.params.imageId
    );

    validation.parse(
      validation.emptyBody,
      req.body
    );

    return service.removeImage(
      productId,
      imageId,
      readOptionalProductVersion(req)
    );
  })
};
