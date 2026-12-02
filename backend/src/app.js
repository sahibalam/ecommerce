const express = require("express");
const cors = require("cors");
const helmet = require("helmet");
const cookieParser = require("cookie-parser");

const env = require("./config/env");
const apiRoutes = require("./routes");
const notFound = require("./middlewares/notFound");
const errorHandler = require("./middlewares/errorHandler");

const app = express();

// Disable Express identification
app.disable("x-powered-by");

// Security headers
app.use(helmet());

// CORS configuration
app.use(
  cors({
    origin(origin, callback) {
      if (!origin || env.CORS_ORIGINS.includes(origin)) {
        return callback(null, true);
      }

      const error = new Error("Origin not allowed");
      error.statusCode = 403;

      return callback(error);
    },

    credentials: true,

    methods: [
      "GET",
      "POST",
      "PUT",
      "PATCH",
      "DELETE",
      "OPTIONS"
    ],

    allowedHeaders: [
      "Content-Type",
      "Authorization", "X-Product-Version"]
  })
);

// Request body parsing
app.use("/api/" + env.API_VERSION + "/webhooks", require("./routes/paymentWebhook.routes"));

// Phase 13G: Tracking request body protection
app.use(
  `/api/${env.API_VERSION}/integrations/botclap/tracking`,
  require("./middlewares/botclapTrackingRateLimit"),
  require("./middlewares/botclapTrackingRequestGuard"),
  express.json({
    limit: "8kb",
    strict: true,
    inflate: false
  })
);

app.use(express.json({ limit: "1mb" }));

app.use(
  express.urlencoded({
    extended: false,
    limit: "1mb"
  })
);

app.use(cookieParser());

// Root endpoint
app.get("/", (req, res) => {
  res.status(200).json({
    success: true,
    message: "Welcome to Beauty Ecommerce API"
  });
});

// Versioned API routes
app.use(`/api/${env.API_VERSION}`, apiRoutes);

// Error handling
app.use(notFound);
app.use(errorHandler);

module.exports = app;