const mongoose = require("mongoose");

const CatalogError = require("../utils/catalogError");

const LOCK_COLLECTION = "catalog_mutation_locks";
const LOCK_ID = "catalog";

async function withCatalogTransaction(operation) {
  const session = await mongoose.connection.startSession();

  try {
    return await session.withTransaction(
      async () => {
        const result = await mongoose.connection.db
          .collection(LOCK_COLLECTION)
          .updateOne(
            { _id: LOCK_ID },
            { $inc: { revision: 1 } },
            { session }
          );

        if (result.matchedCount !== 1) {
          throw new CatalogError(
            503,
            "CATALOG_NOT_INITIALIZED",
            "Catalog database is not initialized"
          );
        }

        return operation(session);
      },
      {
        readConcern: { level: "snapshot" },
        writeConcern: { w: "majority" },
        readPreference: "primary",
        maxCommitTimeMS: 10000
      }
    );
  } finally {
    await session.endSession();
  }
}

module.exports = {
  LOCK_COLLECTION,
  LOCK_ID,
  withCatalogTransaction
};
