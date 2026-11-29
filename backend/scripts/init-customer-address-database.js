const assert = require("node:assert/strict");

const env = require("../src/config/env");

const {
  connectDatabase,
  disconnectDatabase
} = require("../src/config/database");

const Address = require("../src/models/CustomerAddress");

async function main() {
  assert.equal(env.NODE_ENV, "development");

  assert.equal(
    env.MONGODB_DB_NAME,
    "beauty_ecommerce_dev"
  );

  assert.equal(
    new URL(env.MONGODB_URI).username,
    "beauty_ecommerce_dev_user"
  );

  const connection = await connectDatabase();

  assert.equal(connection.name, "beauty_ecommerce_dev");

  console.log("Database safety: PASS");

  try {
    await Address.createCollection();
  } catch (error) {
    if (error.code !== 48) throw error;
  }

  await Address.createIndexes();

  const indexes = await Address.collection.indexes();

  const uniqueDefault = indexes.find(index =>
    index.name === "unique_customer_default_address"
  );

  assert.ok(uniqueDefault);
  assert.equal(uniqueDefault.unique, true);

  assert.deepEqual(uniqueDefault.key, {
    customerId: 1
  });

  assert.deepEqual(
    uniqueDefault.partialFilterExpression,
    { isDefault: true }
  );

  assert.ok(indexes.some(index =>
    index.key.customerId === 1 &&
    index.key.createdAt === 1
  ));

  console.log("Customer ownership index: PASS");
  console.log("Unique default address index: PASS");
  console.log("Total indexes:", indexes.length);

  console.log("ADDRESS DATABASE INITIALIZATION PASSED");
}

main()
  .finally(disconnectDatabase)
  .catch(error => {
    console.error("FAILED:", error.name, error.code || "");
    process.exitCode = 1;
  });
