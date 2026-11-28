const assert = require("node:assert/strict");

const env = require("../src/config/env");

const {
  connectDatabase,
  disconnectDatabase
} = require("../src/config/database");

const Product = require("../src/models/Product");

async function main() {
  assert.equal(env.NODE_ENV, "development");
  assert.equal(env.MONGODB_DB_NAME, "beauty_ecommerce_dev");

  assert.equal(
    new URL(env.MONGODB_URI).username,
    "beauty_ecommerce_dev_user"
  );

  const connection = await connectDatabase();

  assert.equal(connection.name, "beauty_ecommerce_dev");

  try {
    await Product.createCollection();
  } catch (error) {
    if (error.code !== 48) throw error;
  }

  await Product.createIndexes();

  const indexes = await Product.collection.indexes();

  for (const [keys, options] of Product.schema.indexes()) {
    const index = indexes.find(item =>
      JSON.stringify(item.key) === JSON.stringify(keys)
    );

    assert.ok(index, "Required product index missing");

    assert.equal(
      Boolean(index.unique),
      Boolean(options.unique)
    );
  }

  console.log("Product Collection: VERIFIED");

  for (const index of indexes) {
    console.log(
      "  " + index.name +
      (index.unique ? " [UNIQUE]" : "")
    );
  }

  console.log("Product Database Initialization: PASS");
}

main()
  .catch(error => {
    console.error(
      "Product initialization failed:",
      error.name,
      error.code || ""
    );

    process.exitCode = 1;
  })
  .finally(async () => {
    await disconnectDatabase();
  });
