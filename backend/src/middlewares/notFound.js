function notFound(req, res) {
  return res.status(404).json({
    success: false,
    message: "API endpoint not found",
    code: "ROUTE_NOT_FOUND"
  });
}

module.exports = notFound;