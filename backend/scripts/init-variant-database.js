const assert = require("node:assert/strict");

const env = require("../src/config/env");

const {
  connectDatabase,
  disconnectDatabase
} = require("../src/config/database");

const models = [
  require("../src/models/ProductVariant"),
  require("../src/models/InventoryMovement"),
  require("../src/models/InventoryReservation")
];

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

  for (const Model of models) {
    try {
      await Model.createCollection();
    } catch (error) {
      if (error.code !== 48) throw error;
    }

    await Model.createIndexes();

    const indexes = await Model.collection.indexes();

    for (const [keys, options] of Model.schema.indexes()) {
      const index = indexes.find(item =>
        JSON.stringify(item.key) === JSON.stringify(keys)
      );

      assert.ok(index, "Required index missing");

      assert.equal(
        Boolean(index.unique),
        Boolean(options.unique)
      );

      assert.equal(
        index.expireAfterSeconds,
        options.expireAfterSeconds
      );
    }

    console.log(
      Model.collection.name + ": VERIFIED"
    );

    console.log("Indexes:", indexes.length);
  }

  console.log("Variant database initialization: PASS");
}

main()
  .catch(error => {
    console.error(
      "Initialization failed:",
      error.name,
      error.code || ""
    );

    process.exitCode = 1;
  })
  .finally(async () => {
    await disconnectDatabase();
  });
