const assert = require("node:assert/strict");
const env = require("../src/config/env");
const db = require("../src/config/database");

const {
  processPendingEvents
} = require("../src/services/paymentWebhookProcessor");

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

  await db.connectDatabase();

  const result = await processPendingEvents({
    limit: 50,
    dryRun: !process.argv.includes("--apply")
  });

  console.log(JSON.stringify(result, null, 2));

  if (result.failed) process.exitCode = 1;
}

main().catch(error => {
  console.error(error.name);
  process.exitCode = 1;
}).finally(db.disconnectDatabase);
