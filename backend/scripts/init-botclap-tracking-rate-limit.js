"use strict";

const assert = require("node:assert/strict");
const mongoose = require("mongoose");

const {
  connectDatabase
} = require("../src/config/database");

const {
  COLLECTION
} = require("../src/services/botclapTrackingDistributedRateLimit");

async function main() {
  const expectedDatabase =
    process.env.TRACKING_EXPECTED_DATABASE;

  if (!expectedDatabase) {
    throw Error("TRACKING_EXPECTED_DATABASE is required");
  }

  const apply = process.argv.includes("--apply");

  if (
    apply &&
    process.env.TRACKING_INDEX_PROVISION_CONFIRM !==
      "CREATE_TRACKING_RATE_LIMIT_INDEX"
  ) {
    throw Error("Explicit provisioning confirmation required");
  }

  await connectDatabase();

  const db = mongoose.connection.db;

  assert.ok(db);
  assert.equal(db.databaseName, expectedDatabase);

  console.log("Database identity verified");

  const existing = await db.listCollections(
    { name: COLLECTION },
    { nameOnly: true }
  ).toArray();

  if (!existing.length && !apply) {
    console.log("Tracking collection not provisioned");
    console.log("READ ONLY: no changes performed");
    return;
  }

  if (!existing.length) {
    await db.createCollection(COLLECTION);
  }

  const collection = db.collection(COLLECTION);

  let indexes = await collection.indexes();

  const ttlIndexes = indexes.filter(index =>
    Object.hasOwn(index.key, "expiresAt")
  );

  if (ttlIndexes.length) {
    assert.equal(ttlIndexes.length, 1);

    const index = ttlIndexes[0];

    assert.deepEqual(index.key, { expiresAt: 1 });
    assert.equal(index.expireAfterSeconds, 0);
    assert.equal(index.sparse === true, false);
    assert.equal(Boolean(index.partialFilterExpression), false);

  } else if (apply) {
    await collection.createIndex(
      { expiresAt: 1 },
      {
        name: "expiresAt_1",
        expireAfterSeconds: 0
      }
    );
  }

  indexes = await collection.indexes();

  assert.ok(indexes.some(index =>
    index.name === "_id_"
  ));

  const ready = indexes.some(index =>
    Object.keys(index.key).length === 1 &&
    index.key.expiresAt === 1 &&
    index.expireAfterSeconds === 0
  );

  console.log("Tracking TTL index ready:", ready);
  console.log("Apply mode:", apply);

  if (apply) assert.equal(ready, true);
}

main()
  .catch(error => {
    console.error("Provisioning failed:", error.name);
    process.exitCode = 1;
  })
  .finally(async () => {
    await mongoose.disconnect();
  });
