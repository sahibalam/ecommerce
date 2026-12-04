"use strict";

const mongoose = require("mongoose");

const COLLECTION = "botclap_event_transport_aliases";

function validateConfiguration(env) {

  if (env.MIGRATION_PROVISION_APPROVAL !==
      "PROVISION_TRANSPORT_ALIAS_COLLECTION") {
    throw new Error("EXPLICIT_APPROVAL_REQUIRED");
  }

  if (!env.MIGRATION_DATABASE_URI ||
      !env.MIGRATION_DATABASE_NAME) {
    throw new Error("DATABASE_CONFIGURATION_REQUIRED");
  }

  if (!/^[a-zA-Z0-9_-]{1,63}$/.test(
      env.MIGRATION_DATABASE_NAME)) {
    throw new Error("INVALID_DATABASE_NAME");
  }

  return {
    uri: env.MIGRATION_DATABASE_URI,
    database: env.MIGRATION_DATABASE_NAME
  };

}

async function provision(env = process.env) {

  const config = validateConfiguration(env);

  try {

    await mongoose.connect(config.uri, {
      dbName: config.database,
      autoCreate: false,
      autoIndex: false,
      serverSelectionTimeoutMS: 10000
    });

    const db = mongoose.connection.db;

    if (db.databaseName !== config.database) {
      throw new Error("DATABASE_NAME_MISMATCH");
    }

    const existing = await db.listCollections({
      name: COLLECTION
    }).toArray();

    if (!existing.length) {

      try {
        await db.createCollection(COLLECTION, {
          writeConcern: { w: "majority" }
        });
      } catch (error) {
        if (error.code !== 48) throw error;
      }

    }

    const indexes = await db
      .collection(COLLECTION)
      .indexes();

    if (!indexes.some(index =>
      index.name === "_id_" &&
      index.key?._id === 1
    )) {
      throw new Error("PRIMARY_INDEX_MISSING");
    }

    console.log("TRANSPORT_ALIAS_COLLECTION=VERIFIED");
    console.log("PRIMARY_INDEX=VERIFIED");
    console.log("EXISTING_OUTBOX_RECORDS=UNCHANGED");

  } finally {
    await mongoose.disconnect();
  }

}

module.exports = {
  validateConfiguration,
  provision
};

if (require.main === module) {
  provision().catch(error => {
    console.error("PROVISIONING_FAILED", {
      name: error.name,
      code: typeof error.code === "number"
        ? error.code
        : null
    });
    process.exitCode = 1;
  });
}
