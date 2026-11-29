const assert = require("node:assert/strict");
const mongoose = require("mongoose");

const env = require("../src/config/env");

const {
  connectDatabase,
  disconnectDatabase
} = require("../src/config/database");

const Product = require("../src/models/Product");
const ProductVariant = require("../src/models/ProductVariant");
const InventoryReservation = require("../src/models/InventoryReservation");

const {
  withCatalogTransaction
} = require("../src/services/catalogTransaction");

const apply = process.argv.includes("--apply");

const filter = {
  $or: [
    { productType: { $exists: false } },
    { reservedQuantity: { $exists: false } }
  ]
};

async function inspect(session, write) {
  const products = await Product.collection
    .find(filter, { session })
    .toArray();

  const results = [];

  for (const product of products) {
    const changes = {};

    const missingType =
      product.productType === undefined;

    const missingReserved =
      product.reservedQuantity === undefined;

    assert.ok(
      Number.isSafeInteger(product.stockQuantity) &&
      product.stockQuantity >= 0 &&
      product.stockQuantity <= 100000000,
      "Invalid stock: " + product.sku
    );

    const variants = await ProductVariant
      .countDocuments({
        productId: product._id
      })
      .session(session);

    const reservations = await InventoryReservation
      .countDocuments({
        productId: product._id
      })
      .session(session);

    if (missingType) {
      assert.equal(
        variants,
        0,
        "Legacy product has variants: " + product.sku
      );

      changes.productType = "simple";
    }

    if (missingReserved) {
      assert.equal(
        reservations,
        0,
        "Reservation history requires manual review: " +
          product.sku
      );

      changes.reservedQuantity = 0;
    }

    const type =
      changes.productType ?? product.productType;

    const reserved =
      changes.reservedQuantity ?? product.reservedQuantity;

    assert.ok(
      ["simple", "variable"].includes(type),
      "Invalid product type: " + product.sku
    );

    assert.ok(
      Number.isSafeInteger(reserved) &&
      reserved >= 0 &&
      reserved <= product.stockQuantity,
      "Invalid reserved stock: " + product.sku
    );

    if (type === "variable") {
      assert.equal(product.stockQuantity, 0);
      assert.equal(reserved, 0);
      assert.equal(product.trackInventory, true);
      assert.equal(product.allowBackorders, false);
    }

    if (product.trackInventory === false) {
      assert.equal(reserved, 0);
    }

    if (write) {
      assert.ok(
        Number.isSafeInteger(product.__v) &&
        product.__v >= 0,
        "Invalid product version: " + product.sku
      );

      const result = await Product.collection.updateOne(
        {
          _id: product._id,
          __v: product.__v
        },
        {
          $set: {
            ...changes,
            updatedAt: new Date()
          },
          $inc: { __v: 1 }
        },
        { session }
      );

      assert.equal(result.modifiedCount, 1);

      const updated = await Product.collection.findOne(
        { _id: product._id },
        { session }
      );

      for (const field of [
        "sku",
        "stockQuantity",
        "sellingPrice",
        "mrp",
        "status",
        "images"
      ]) {
        assert.deepEqual(
          updated[field],
          product[field],
          "Unexpected modification: " + field
        );
      }

      assert.equal(updated.productType, type);
      assert.equal(updated.reservedQuantity, reserved);
    }

    results.push({
      sku: product.sku,
      productType: type,
      stock: product.stockQuantity,
      reserved,
      action: write ? "Migrated" : "Preview"
    });
  }

  return results;
}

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

  console.log(
    "Mode:",
    apply ? "APPLY MIGRATION" : "READ ONLY"
  );

  let results;

  if (apply) {
    results = await withCatalogTransaction(
      session => inspect(session, true)
    );
  } else {
    const session =
      await mongoose.connection.startSession();

    try {
      results = await inspect(session, false);
    } finally {
      await session.endSession();
    }
  }

  console.table(results);

  const remaining =
    await Product.collection.countDocuments(filter);

  console.log("Products processed:", results.length);
  console.log("Remaining legacy products:", remaining);

  if (apply) {
    assert.equal(remaining, 0);
    console.log("PASS: Legacy inventory migration");
    console.log("PASS: Existing stock and prices preserved");
  } else {
    console.log("PASS: Read-only migration inspection");
  }
}

main()
  .catch(error => {
    console.error("FAILED:", error.message);
    process.exitCode = 1;
  })
  .finally(disconnectDatabase);
