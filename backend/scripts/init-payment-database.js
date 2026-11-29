const assert = require("node:assert/strict");
const mongoose = require("mongoose");

const env = require("../src/config/env");
const db = require("../src/config/database");
const Payment = require("../src/models/PaymentAttempt");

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

  await db.connectDatabase();

  assert.equal(
    mongoose.connection.name,
    "beauty_ecommerce_dev"
  );

  try {
    await Payment.createCollection();
  } catch (error) {
    if (error.code !== 48) throw error;
  }

  await Payment.createIndexes();

  const indexes = await Payment.collection.indexes();

  assert.ok(indexes.some(index =>
    index.unique &&
    index.key.checkoutReservationId === 1
  ));

  assert.ok(indexes.some(index =>
    index.unique &&
    index.key.razorpayOrderId === 1
  ));

  assert.ok(indexes.some(index =>
    index.unique &&
    index.key.razorpayPaymentId === 1
  ));

  console.log("PASS: Payment database initialized");
  console.log("PASS: Unique payment indexes");
}

main().catch(error => {
  console.error(error.name,error.message);
  process.exitCode = 1;
}).finally(db.disconnectDatabase);
