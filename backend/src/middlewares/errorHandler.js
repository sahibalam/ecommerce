
function errorHandler(err, req, res, next) {
  if (res.headersSent) {
    return next(err);
  }

  const candidate = err.statusCode || err.status;

  const statusCode =
    Number.isInteger(candidate) &&
    candidate >= 400 &&
    candidate <= 599
      ? candidate
      : 500;

  if (statusCode >= 500) {
    console.error("API Error:", {
      statusCode,
      category: "UNHANDLED_SERVER_ERROR"
    });
  }

  return res.status(statusCode).json({
    success: false,

    message:
      statusCode >= 500
        ? "Internal server error"
        : "Request could not be processed",

    code:
      statusCode >= 500
        ? "INTERNAL_SERVER_ERROR"
        : "REQUEST_ERROR"
  });
}

module.exports = errorHandler;
