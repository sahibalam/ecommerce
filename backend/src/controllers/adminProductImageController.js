const service =
  require("../services/productImageService");

const validation =
  require("../validators/productImageValidation");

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

      const rawAdminId =
        req.admin?._id || req.admin?.id;

      if (!rawAdminId) {
        throw new CatalogError(
          401,
          "ADMIN_AUTH_REQUIRED",
          "Admin authentication required"
        );
      }

      const adminId = validation.parse(
        validation.objectId,
        String(rawAdminId)
      );

      return await operation(
        req,
        res,
        productId,
        adminId
      );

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
        "Product image operation failed:",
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
  requestUpload: handler(
    async (req, res, productId, adminId) => {
      const input = validation.parse(
        validation.uploadRequest,
        req.body
      );

      const data = await service.requestUpload(
        productId,
        adminId,
        input,
        readOptionalProductVersion(req)
      );

      return res.status(201).json({
        success: true,
        data
      });
    }
  ),

  confirmUpload: handler(
    async (req, res, productId, adminId) => {
      const input = validation.parse(
        validation.confirmRequest,
        req.body
      );

      const data = await service.confirmUpload(
        productId,
        adminId,
        input,
        readOptionalProductVersion(req)
      );

      return res.status(200).json({
        success: true,
        data
      });
    }
  ),

  listImages: handler(
    async (req, res, productId) => {
      const data =
        await service.listImages(productId);

      return res.status(200).json({
        success: true,
        data
      });
    }
  )
};
