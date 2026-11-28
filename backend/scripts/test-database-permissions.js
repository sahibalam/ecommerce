const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");

const {
  connectDatabase,
  disconnectDatabase
} = require("../src/config/database");

async function run() {
  let collection;
  let insertedId;

  const testId = randomUUID();

  try {
    console.log("===== DATABASE PERMISSION TEST =====");

    const connection = await connectDatabase();

    // Safety check
    assert.equal(
      connection.name,
      "beauty_ecommerce_dev",
      "Unexpected database. Test aborted."
    );

    console.log("Database:", connection.name);
    console.log("Database Safety Check: PASS");

    collection = connection.db.collection(
      "_development_connection_tests"
    );

    // CREATE
    const inserted = await collection.insertOne({
      testId,
      purpose: "Database permission verification",
      status: "created",
      createdAt: new Date()
    });

    insertedId = inserted.insertedId;

    assert.equal(inserted.acknowledged, true);

    console.log("CREATE Permission: PASS");

    // READ
    const document = await collection.findOne({
      _id: insertedId,
      testId
    });

    assert.ok(document);
    assert.equal(document.status, "created");

    console.log("READ Permission: PASS");

    // UPDATE
    const updated = await collection.updateOne(
      {
        _id: insertedId,
        testId
      },
      {
        $set: {
          status: "updated",
          updatedAt: new Date()
        }
      }
    );

    assert.equal(updated.matchedCount, 1);
    assert.equal(updated.modifiedCount, 1);

    const updatedDocument = await collection.findOne({
      _id: insertedId,
      testId
    });

    assert.equal(updatedDocument.status, "updated");

    console.log("UPDATE Permission: PASS");

    // DELETE
    const deleted = await collection.deleteOne({
      _id: insertedId,
      testId
    });

    assert.equal(deleted.deletedCount, 1);

    console.log("DELETE Permission: PASS");

    // Verify cleanup
    const remaining = await collection.countDocuments({
      testId
    });

    assert.equal(remaining, 0);

    console.log("Test Document Cleanup: PASS");

    console.log("==============================");
    console.log("ALL DATABASE PERMISSION TESTS PASSED");
    console.log("==============================");

  } catch (error) {
    console.error("Database Permission Test: FAILED");
    console.error("Error Type:", error.name);
    console.error("Error Code:", error.code || "N/A");

    process.exitCode = 1;

  } finally {
    if (collection && insertedId) {
      try {
        await collection.deleteOne({
          _id: insertedId,
          testId
        });
      } catch {
        console.error("Test document cleanup failed");
        process.exitCode = 1;
      }
    }

    await disconnectDatabase();

    console.log("MongoDB Disconnected");
  }
}

run();