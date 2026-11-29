const assert = require("node:assert/strict");
const env = require("../src/config/env");

const {
  connectDatabase,
  disconnectDatabase
} = require("../src/config/database");

const Cart = require("../src/models/CustomerCart");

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

  assert.equal(
    connection.name,
    "beauty_ecommerce_dev"
  );

  try {
    await Cart.createCollection();
  } catch (error) {
    if (error.code !== 48) throw error;
  }

  await Cart.createIndexes();

  const indexes = await Cart.collection.indexes();

  assert.ok(indexes.some(index =>
    index.unique === true &&
    index.key.customerId === 1
  ));

  console.log("PASS: Customer cart collection");
  console.log("PASS: Unique customer ownership index");
  console.log("CART DATABASE INITIALIZATION PASSED");
}

main()
  .finally(disconnectDatabase)
  .catch(error => {
    console.error("FAILED:", error.name, error.code || "");
    process.exitCode = 1;
  });
