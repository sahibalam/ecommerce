const CatalogError = require("./catalogError");

const PRODUCT_VERSION_HEADER = "X-Product-Version";

function isValidProductVersion(value) {
  return Number.isSafeInteger(value) &&
    value >= 0;
}

function parseProductVersion(value) {
  if (value === undefined || value === null) {
    throw new CatalogError(
      428,
      "PRODUCT_VERSION_REQUIRED",
      "Product version is required. Reload the product."
    );
  }

  if (
    typeof value !== "string" ||
    !/^(0|[1-9][0-9]*)$/.test(value)
  ) {
    throw new CatalogError(
      400,
      "INVALID_PRODUCT_VERSION",
      "Invalid product version"
    );
  }

  const version = Number(value);

  if (!isValidProductVersion(version)) {
    throw new CatalogError(
      400,
      "INVALID_PRODUCT_VERSION",
      "Invalid product version"
    );
  }

  return version;
}

function getProductVersion(product) {
  const version = product?.__v;

  if (!isValidProductVersion(version)) {
    throw new CatalogError(
      503,
      "PRODUCT_VERSION_UNAVAILABLE",
      "Product version is unavailable"
    );
  }

  return version;
}

function assertProductVersion(
  product,
  expectedVersion
) {
  if (expectedVersion === undefined ||
      expectedVersion === null) {
    throw new CatalogError(
      428,
      "PRODUCT_VERSION_REQUIRED",
      "Product version is required. Reload the product."
    );
  }

  if (!isValidProductVersion(expectedVersion)) {
    throw new CatalogError(
      400,
      "INVALID_PRODUCT_VERSION",
      "Invalid product version"
    );
  }

  const currentVersion =
    getProductVersion(product);

  if (currentVersion !== expectedVersion) {
    const error = new CatalogError(
      409,
      "PRODUCT_UPDATE_CONFLICT",
      "Product changed since it was opened. Reload and review the latest information."
    );

    error.expectedVersion = expectedVersion;
    error.currentVersion = currentVersion;

    throw error;
  }

  return currentVersion;
}

function getVersionConflictDetails(error) {
  if (
    error?.code !== "PRODUCT_UPDATE_CONFLICT" ||
    !isValidProductVersion(error.expectedVersion) ||
    !isValidProductVersion(error.currentVersion)
  ) {
    return {};
  }

  return {
    expectedVersion: error.expectedVersion,
    currentVersion: error.currentVersion
  };
}

// Temporary compatibility during frontend migration.
function readOptionalProductVersion(req) {
  const value = req.get(PRODUCT_VERSION_HEADER);

  if (value === undefined) {
    return undefined;
  }

  return parseProductVersion(value);
}

module.exports = {
  readOptionalProductVersion,
  PRODUCT_VERSION_HEADER,
  isValidProductVersion,
  parseProductVersion,
  getProductVersion,
  assertProductVersion,
  getVersionConflictDetails
};
