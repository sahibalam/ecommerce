const {
  PRODUCT_VERSION_HEADER,
  parseProductVersion
} = require("../utils/productVersion");

const CatalogError =
  require("../utils/catalogError");

function requireProductVersion(req, res, next) {
  res.set("Cache-Control", "no-store");

  try {
    req.expectedProductVersion =
      parseProductVersion(
        req.get(PRODUCT_VERSION_HEADER)
      );

    return next();

  } catch (error) {
    if (error instanceof CatalogError) {
      return res.status(error.statusCode).json({
        success: false,
        code: error.code,
        message: error.message
      });
    }

    return next(error);
  }
}

module.exports = requireProductVersion;
