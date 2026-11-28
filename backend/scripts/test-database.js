const assert = require("node:assert/strict");
const db = require("../src/config/database");

async function run() {
  try {
    console.log("===== INITIAL STATUS =====");
    console.log(db.getDatabaseStatus());

    console.log("===== CONCURRENT CONNECTION TEST =====");

    const [first, second] = await Promise.all([
      db.connectDatabase(),
      db.connectDatabase()
    ]);

    assert.equal(first, second);
    assert.equal(first.name, "beauty_ecommerce_dev");

    console.log("Concurrent Connection: PASS");

    console.log("===== CONNECTION REUSE TEST =====");

    const third = await db.connectDatabase();

    assert.equal(first, third);

    console.log("Connection Reuse: PASS");

    await third.db.command({ ping: 1 });

    console.log("MongoDB Ping: PASS");
    console.log(db.getDatabaseStatus());

  } catch (error) {
    console.error("Test Failed:", error.name);
    process.exitCode = 1;

  } finally {
    await db.disconnectDatabase();

    console.log("===== FINAL STATUS =====");
    console.log(db.getDatabaseStatus());
  }
}

run();