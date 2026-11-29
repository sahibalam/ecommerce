const assert = require("node:assert/strict");
const mongoose = require("mongoose");

const env = require("../src/config/env");

const {
  connectDatabase,
  disconnectDatabase
} = require("../src/config/database");

const CheckoutSession =
  require("../src/models/CheckoutSession");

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

  await connectDatabase();

  assert.equal(
    mongoose.connection.name,
    "beauty_ecommerce_dev"
  );

  try {
    await CheckoutSession.createCollection();
  } catch (error) {
    if (error.code !== 48) throw error;
  }

  await CheckoutSession.createIndexes();

  const indexes =
    await CheckoutSession.collection.indexes();

  assert.ok(indexes.some(index =>
    index.key.tokenHash === 1 &&
    index.unique === true
  ));

  assert.ok(indexes.some(index =>
    index.key.expiresAt === 1 &&
    index.expireAfterSeconds === 0
  ));

  console.log("PASS: Checkout session collection");
  console.log("PASS: Unique token hash index");
  console.log("PASS: Automatic expiry index");
}

main()
  .catch(error => {
    console.error(error.name, error.code || "");
    process.exitCode = 1;
  })
  .finally(disconnectDatabase);
