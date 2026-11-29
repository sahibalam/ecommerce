const assert = require("node:assert/strict");
const mongoose = require("mongoose");

const env = require("../src/config/env");

const {
  connectDatabase,
  disconnectDatabase
} = require("../src/config/database");

const ShippingSettings =
  require("../src/models/ShippingSettings");

async function main() {
  assert.equal(env.NODE_ENV, "development");

  assert.equal(
    env.MONGODB_DB_NAME,
    "beauty_ecommerce_dev"
  );

  await connectDatabase();

  assert.equal(
    mongoose.connection.name,
    "beauty_ecommerce_dev"
  );

  try {
    await ShippingSettings.createCollection();
  } catch (error) {
    if (error.code !== 48) throw error;
  }

  await ShippingSettings.updateOne(
    { _id: "store" },
    {
      $setOnInsert: {
        enabled: true,
        standardCharge: 4900,
        freeShippingEnabled: true,
        freeShippingThreshold: 99900,
        currency: "INR",
        country: "India",
        revision: 0
      }
    },
    {
      upsert: true,
      runValidators: true,
      timestamps: false
    }
  );

  const settings = await ShippingSettings
    .findById("store")
    .lean();

  assert.ok(settings);

  console.log("PASS: Shipping settings initialized");
  console.log({
    enabled: settings.enabled,
    standardCharge: settings.standardCharge,
    freeShippingEnabled: settings.freeShippingEnabled,
    freeShippingThreshold: settings.freeShippingThreshold,
    revision: settings.revision
  });
}

main()
  .catch(error => {
    console.error(error.name, error.message);
    process.exitCode = 1;
  })
  .finally(disconnectDatabase);
