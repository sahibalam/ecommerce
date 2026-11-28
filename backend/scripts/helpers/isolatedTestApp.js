const express = require("express");
const crypto = require("node:crypto");
const { isIP } = require("node:net");

function createIsolatedTestApp(app) {
  if (
    process.env.NODE_ENV !== "development" ||
    process.env.AWS_LAMBDA_FUNCTION_NAME
  ) {
    throw new Error(
      "Test IP isolation is restricted to local development"
    );
  }

  const clientIp = "2001:db8:" + Array.from(
    { length: 6 },
    () => crypto.randomBytes(2).toString("hex")
  ).join(":");

  if (isIP(clientIp) !== 6) {
    throw new Error("Invalid simulated client IP");
  }

  const testApp = express();

  // Test-only trusted API Gateway context.
  // Never installed in the production application.
  testApp.use((req, res, next) => {
    req.apiGateway = {
      event: {
        requestContext: {
          http: {
            sourceIp: clientIp
          }
        }
      }
    };

    next();
  });

  testApp.use(app);

  return {
    testApp,
    clientIp
  };
}

module.exports = {
  createIsolatedTestApp
};
