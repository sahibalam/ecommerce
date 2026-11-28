const assert = require("node:assert/strict");

const env = require("../src/config/env");

const db = require("../src/config/database");

const {
  LOCK_COLLECTION,
  LOCK_ID,
  withCatalogTransaction
} = require("../src/services/catalogTransaction");

async function main() {
  assert.equal(env.NODE_ENV, "development");
  assert.equal(env.MONGODB_DB_NAME, "beauty_ecommerce_dev");

  assert.equal(
    new URL(env.MONGODB_URI).username,
    "beauty_ecommerce_dev_user"
  );

  const connection = await db.connectDatabase();

  assert.equal(connection.name, "beauty_ecommerce_dev");

  const collection = connection.db.collection(
    LOCK_COLLECTION
  );

  await collection.updateOne(
    { _id: LOCK_ID },
    { $setOnInsert: { revision: 0 } },
    { upsert: true }
  );

  const before = await collection.findOne({
    _id: LOCK_ID
  });

  await withCatalogTransaction(async session => {
    const document = await collection.findOne(
      { _id: LOCK_ID },
      { session }
    );

    assert.equal(
      document.revision,
      before.revision + 1
    );
  });

  const after = await collection.findOne({
    _id: LOCK_ID
  });

  assert.equal(after.revision, before.revision + 1);

  console.log("Catalog Lock Initialization: PASS");
  console.log("Write Transaction Commit: PASS");

  await assert.rejects(
    withCatalogTransaction(async () => {
      throw new Error("Intentional rollback test");
    }),
    /Intentional rollback test/
  );

  const rolledBack = await collection.findOne({
    _id: LOCK_ID
  });

  assert.equal(
    rolledBack.revision,
    after.revision
  );

  console.log("Write Transaction Rollback: PASS");
}

main()
  .catch(error => {
    console.error(
      "Lock initialization failed:",
      error.name,
      error.code || ""
    );

    process.exitCode = 1;
  })
  .finally(async () => {
    await db.disconnectDatabase();
  });
