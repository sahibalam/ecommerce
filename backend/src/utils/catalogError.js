class CatalogError extends Error {
  constructor(statusCode, code, message) {
    super(message);

    this.name = "CatalogError";
    this.statusCode = statusCode;
    this.code = code;
  }
}

module.exports = CatalogError;
