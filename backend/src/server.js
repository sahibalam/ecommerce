const app = require("./app");
const env = require("./config/env");

const {
  disconnectDatabase
} = require("./config/database");

const server = app.listen(
  env.PORT,
  "127.0.0.1",
  () => {
    console.log("==============================");
    console.log("Beauty Ecommerce Backend");
    console.log("==============================");
    console.log(`Environment: ${env.NODE_ENV}`);
    console.log(`Port: ${env.PORT}`);
    console.log(
      `API: http://localhost:${env.PORT}/api/${env.API_VERSION}`
    );
    console.log("==============================");
  }
);

server.on("error", (error) => {
  console.error("Server startup failed:", error.message);
  process.exit(1);
});

let shuttingDown = false;

function shutdown(signal) {
  if (shuttingDown) {
    return;
  }

  shuttingDown = true;

  console.log(`Received ${signal}`);
  console.log("Shutting down backend...");

  const timeout = setTimeout(() => {
    console.error("Graceful shutdown timed out");
    process.exit(1);
  }, 10000);

  timeout.unref();

  server.close(async (error) => {
    try {
      if (error) {
        throw error;
      }

      await disconnectDatabase();

      console.log("MongoDB disconnected");
      console.log("Backend stopped successfully");

      clearTimeout(timeout);
      process.exit(0);

    } catch (error) {
      console.error("Shutdown failed:", error.name);

      clearTimeout(timeout);
      process.exit(1);
    }
  });
}

process.on("SIGINT", () => shutdown("SIGINT"));
process.on("SIGTERM", () => shutdown("SIGTERM"));