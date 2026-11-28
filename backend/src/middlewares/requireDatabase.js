const {
  connectDatabase
} = require("../config/database");

async function requireDatabase(req, res, next) {
  try {
    await connectDatabase();

    return next();

  } catch (error) {
    console.error("Database unavailable:", error.name);

    return res.status(503).json({
      success: false,
      message: "Database temporarily unavailable",
      code: "DATABASE_UNAVAILABLE"
    });
  }
}

module.exports = requireDatabase;