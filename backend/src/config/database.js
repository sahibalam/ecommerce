const mongoose = require("mongoose");

const env = require("./env");
const configureDNS = require("./dns");

let connectionPromise = null;

async function connectDatabase() {
  if (mongoose.connection.readyState === 1) {
    return mongoose.connection;
  }

  if (connectionPromise) {
    return connectionPromise;
  }

  if (!env.MONGODB_URI) {
    throw new Error("MONGODB_URI is not configured");
  }

  configureDNS();

  connectionPromise = mongoose
    .connect(env.MONGODB_URI, {
      dbName: env.MONGODB_DB_NAME,

      maxPoolSize: env.MONGODB_MAX_POOL_SIZE,
      minPoolSize: 0,

      serverSelectionTimeoutMS:
        env.MONGODB_SERVER_SELECTION_TIMEOUT_MS,

      connectTimeoutMS: 10000,

      maxIdleTimeMS: 60000,

      autoIndex: false,
      autoCreate: false
    })
    .then(() => {
      console.log("MongoDB connected successfully");
      console.log("Database:", mongoose.connection.name);

      return mongoose.connection;
    })
    .catch((error) => {
      console.error("MongoDB connection failed:", error.name);

      throw error;
    })
    .finally(() => {
      connectionPromise = null;
    });

  return connectionPromise;
}

async function disconnectDatabase() {
  if (connectionPromise) {
    await connectionPromise.catch(() => {});
  }

  await mongoose.disconnect();
}

function getDatabaseStatus() {
  const states = {
    0: "disconnected",
    1: "connected",
    2: "connecting",
    3: "disconnecting"
  };

  return {
    connected: mongoose.connection.readyState === 1,
    status:
      states[mongoose.connection.readyState] || "unknown"
  };
}

module.exports = {
  connectDatabase,
  disconnectDatabase,
  getDatabaseStatus
};