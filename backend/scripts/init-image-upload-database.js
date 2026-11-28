const assert = require("node:assert/strict");

const env = require("../src/config/env");

const {
  connectDatabase,
  disconnectDatabase
} = require("../src/config/database");

const ProductImageUpload =
  require("../src/models/ProductImageUpload");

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
      await ProductImageUpload.createCollection();
    } catch (error) {
      if (error.code !== 48) throw error;
    }

    await ProductImageUpload.createIndexes();

    const indexes =
      await ProductImageUpload.collection.indexes();

    for (const [keys, options] of
      ProductImageUpload.schema.indexes()
    ) {
      const actual = indexes.find(index =>
        JSON.stringify(index.key) ===
        JSON.stringify(keys)
      );

      assert.ok(actual, "Required index missing");

      if (options.unique) {
        assert.equal(actual.unique, true);
      }

      if (options.expireAfterSeconds !== undefined) {
        assert.equal(
          actual.expireAfterSeconds,
          options.expireAfterSeconds
        );
      }

      console.log(
        "PASS: Index",
        JSON.stringify(keys)
      );
    }

    console.log(
      "Image Upload Database Initialized:",
      indexes.length,
      "indexes"
    );
  } finally {
    await disconnectDatabase();
  }
}

run().catch(error => {
  console.error(
    "Database initialization failed:",
    error.name
  );

  process.exitCode = 1;
});
