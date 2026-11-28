const assert = require("node:assert/strict");

const env = require("../src/config/env");

const {
  connectDatabase,
  disconnectDatabase,
} = require("../src/config/database");

async function testDatabaseIsolation() {
  console.log("===== DATABASE ISOLATION TEST =====");

  try {
    assert.equal(env.NODE_ENV, "development");

    assert.equal(
      env.MONGODB_DB_NAME,
      "beauty_ecommerce_dev"
    );

    const uri = new URL(env.MONGODB_URI);

    assert.equal(
      uri.username,
      "beauty_ecommerce_dev_user"
    );

    console.log("Environment Safety Check: PASS");
    console.log("Dedicated User Check: PASS");

    const connection = await connectDatabase();

    assert.equal(
      connection.name,
      "beauty_ecommerce_dev"
    );

    console.log("Correct Database Connection: PASS");

    const allowedDatabase = connection.db;

    await allowedDatabase
      .collection("_development_connection_tests")
      .findOne({});

    console.log("E-commerce Database Access: PASS");

    const client = connection.getClient();

    const restrictedDatabase = client.db("Billing");

  console.log("===== BILLING ACCESS DIAGNOSTIC =====");

let accessDenied = false;

try {
  const result = await restrictedDatabase
    .collection("_permission_isolation_probe")
    .findOne(
      {},
      { projection: { _id: 1 } }
    );

  console.log("Query Executed: YES");
  console.log("Document Returned:", result !== null);

} catch (error) {
  console.log("Query Executed: NO");
  console.log("MongoDB Error Name:", error.name);
  console.log("MongoDB Error Code:", error.code);
  console.log("MongoDB Code Name:", error.codeName);

  const errorMessage = String(error.message || "");

  const isAuthorizationError =
    /not authorized|unauthorized|not allowed|permission denied|access denied/i
      .test(errorMessage);

  console.log(
    "Authorization Error Detected:",
    isAuthorizationError
  );

  accessDenied =
    error.name === "MongoServerError" &&
    (
      error.code === 13 ||
      (
        error.code === 8000 &&
        error.codeName === "AtlasError" &&
        isAuthorizationError
      )
    );
}

assert.equal(
  accessDenied,
  true,
  "Expected Billing database access to be denied"
);


    console.log("Billing Database Access Denied: PASS");

    console.log("==============================");
    console.log("DATABASE ISOLATION TEST PASSED");
    console.log("==============================");

  } catch (error) {
    console.error("DATABASE ISOLATION TEST FAILED");
    console.error("Error Type:", error.name);
    console.error("Error Code:", error.code || "N/A");

    process.exitCode = 1;

  } finally {
    await disconnectDatabase();
    console.log("MongoDB Disconnected");
  }
}

testDatabaseIsolation();