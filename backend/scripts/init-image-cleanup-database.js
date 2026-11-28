const assert = require("node:assert/strict");

const env = require("../src/config/env");

const {
  connectDatabase,
  disconnectDatabase
} = require("../src/config/database");

const Cleanup =
  require("../src/models/ProductImageCleanup");

async function run() {
  assert.equal(env.NODE_ENV, "development");

  assert.equal(
    env.MONGODB_DB_NAME,
    "beauty_ecommerce_dev"
  );

  assert.equal(
    new URL(env.MONGODB_URI).username,
    "beauty_ecommerce_dev_user"
  );

  try {
    const connection = await connectDatabase();

    assert.equal(
      connection.name,
      "beauty_ecommerce_dev"
    );

    try {
      await Cleanup.createCollection();
    } catch (error) {
      if (error.code !== 48) throw error;
    }

    await Cleanup.createIndexes();

    const indexes =
      await Cleanup.collection.indexes();

    for (const [keys, options] of
      Cleanup.schema.indexes()
    ) {
      const index = indexes.find(item =>
        JSON.stringify(item.key) ===
        JSON.stringify(keys)
      );

      assert.ok(index, "Required index missing");

      if (options.unique) {
        assert.equal(index.unique, true);
      }

      if (options.expireAfterSeconds !== undefined) {
        assert.equal(
          index.expireAfterSeconds,
          options.expireAfterSeconds
        );
      }

      console.log("PASS: Index", JSON.stringify(keys));
    }

    console.log(
      "Image Cleanup Database Initialized:",
      indexes.length,
      "indexes"
    );
  } finally {
    await disconnectDatabase();
  }
}

run().catch(error => {
  console.error(
    "Cleanup initialization failed:",
    error.name
  );

  process.exitCode = 1;
});
