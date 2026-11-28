const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");

const { handler } = require("../src/handler");
const env = require("../src/config/env");

const {
  disconnectDatabase,
  getDatabaseStatus
} = require("../src/config/database");

function createEvent(path) {
  return {
    version: "2.0",
    routeKey: "$default",
    rawPath: path,
    rawQueryString: "",

    headers: {
      host: "localhost",
      accept: "application/json",
      "x-forwarded-proto": "https"
    },

    requestContext: {
      accountId: "local",
      apiId: "local-api",
      domainName: "localhost",
      domainPrefix: "localhost",
      requestId: randomUUID(),
      routeKey: "$default",
      stage: "$default",

      http: {
        method: "GET",
        path,
        protocol: "HTTP/1.1",
        sourceIp: "127.0.0.1",
        userAgent: "LambdaLocalTest"
      },

      time: new Date().toISOString(),
      timeEpoch: Date.now()
    },

    isBase64Encoded: false
  };
}

async function invoke(path) {
  const context = {
    awsRequestId: randomUUID(),
    functionName: "beauty-ecommerce-local",
    functionVersion: "$LATEST",
    callbackWaitsForEmptyEventLoop: false,
    getRemainingTimeInMillis: () => 30000
  };

  const response = await handler(
    createEvent(path),
    context
  );

  const rawBody = response.isBase64Encoded
    ? Buffer.from(response.body, "base64").toString("utf8")
    : response.body;

  return {
    statusCode: response.statusCode,
    headers: response.headers,
    body: JSON.parse(rawBody)
  };
}

async function run() {
  const api = `/api/${env.API_VERSION}`;

  try {
    console.log("===== LAMBDA SIMULATION TEST =====");

    // Development environment safety check
    assert.equal(env.NODE_ENV, "development");

    assert.equal(
      env.MONGODB_DB_NAME,
      "beauty_ecommerce_dev"
    );

    // TEST 1: Root endpoint
    const root = await invoke("/");

    assert.equal(root.statusCode, 200);
    assert.equal(root.body.success, true);

    console.log("Lambda Root Endpoint: PASS");

    // TEST 2: Application health
    const health = await invoke(`${api}/health`);

    assert.equal(health.statusCode, 200);
    assert.equal(health.body.data.status, "healthy");

    console.log("Lambda Health Endpoint: PASS");

    // TEST 3: Lazy database connection
    assert.equal(
      getDatabaseStatus().connected,
      false
    );

    console.log("Lazy Database Connection: PASS");

    // TEST 4: Database readiness
    const ready = await invoke(`${api}/health/ready`);

    assert.equal(ready.statusCode, 200);
    assert.equal(ready.body.success, true);
    assert.equal(ready.body.data.database, "connected");

    assert.equal(
      getDatabaseStatus().connected,
      true
    );

    console.log("Lambda Database Readiness: PASS");

    // TEST 5: Simulated warm invocation
    const warm = await invoke(`${api}/health/ready`);

    assert.equal(warm.statusCode, 200);
    assert.equal(warm.body.data.status, "ready");

    console.log("Lambda Warm Invocation: PASS");

    // TEST 6: Unknown endpoint
    const invalid = await invoke(`${api}/invalid`);

    assert.equal(invalid.statusCode, 404);
    assert.equal(
      invalid.body.code,
      "ROUTE_NOT_FOUND"
    );

    console.log("Lambda 404 Handling: PASS");

    console.log("==============================");
    console.log("ALL LAMBDA SIMULATION TESTS PASSED");
    console.log("==============================");

  } catch (error) {
    console.error("Lambda Simulation: FAILED");
    console.error("Error Type:", error.name);
    console.error("Error Code:", error.code || "N/A");

    if (error.name === "AssertionError") {
      console.error("Assertion:", error.message);
    }

    process.exitCode = 1;

  } finally {
    await disconnectDatabase();

    console.log("MongoDB Disconnected");
  }
}

run();