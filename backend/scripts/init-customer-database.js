
const assert = require("node:assert/strict");

const env = require("../src/config/env");

const {
  connectDatabase,
  disconnectDatabase
} = require("../src/config/database");

const Customer = require("../src/models/Customer");
const CustomerSession = require("../src/models/CustomerSession");
const CustomerLoginAttempt = require("../src/models/CustomerLoginAttempt");

const models = [
  Customer,
  CustomerSession,
  CustomerLoginAttempt
];

async function initializeCustomerDatabase() {
  console.log("===== CUSTOMER DATABASE INITIALIZATION =====");

  try {
    assert.equal(env.NODE_ENV, "development");

    assert.equal(
      env.MONGODB_DB_NAME,
      "beauty_ecommerce_dev"
    );

    assert.equal(
      new URL(env.MONGODB_URI).username,
      "beauty_ecommerce_dev_user"
    );

    console.log("Environment Safety Check: PASS");
    console.log("Dedicated Database User: PASS");

    const connection = await connectDatabase();

    assert.equal(
      connection.name,
      "beauty_ecommerce_dev"
    );

    console.log("Database Safety Check: PASS");

    for (const Model of models) {
      const collectionName = Model.collection.name;

      console.log(`\n===== ${collectionName} =====`);

      try {
        await Model.createCollection();

        console.log("Collection: Ready");

      } catch (error) {
        if (error.code !== 48) {
          throw error;
        }

        console.log("Collection: Already exists");
      }

      await Model.createIndexes();

      console.log("Index Creation: PASS");

      const actualIndexes =
        await Model.collection.indexes();

      const expectedIndexes =
        Model.schema.indexes();

      for (const [keys, options] of expectedIndexes) {
        const actual = actualIndexes.find(
          (index) =>
            JSON.stringify(index.key) ===
            JSON.stringify(keys)
        );

        assert.ok(
          actual,
          `Missing index in ${collectionName}`
        );

        if (options.unique === true) {
          assert.equal(actual.unique, true);
        }

        if (options.expireAfterSeconds !== undefined) {
          assert.equal(
            actual.expireAfterSeconds,
            options.expireAfterSeconds
          );
        }

        console.log(`Verified Index: ${actual.name}`);
      }

      console.log(
        "Total Indexes:",
        actualIndexes.length
      );

      console.log("Index Verification: PASS");
    }

    console.log("\n========================================");
    console.log("CUSTOMER DATABASE INITIALIZATION PASSED");
    console.log("========================================");

  } catch (error) {
    console.error("CUSTOMER DATABASE INITIALIZATION FAILED");
    console.error("Error Type:", error.name);
    console.error("Error Code:", error.code || "N/A");

    process.exitCode = 1;

  } finally {
    await disconnectDatabase();
    console.log("MongoDB Disconnected");
  }
}

initializeCustomerDatabase();
