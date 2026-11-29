const assert = require("node:assert/strict");

const env = require("../src/config/env");
const db = require("../src/config/database");

const {
  reconcilePayments
} = require("../src/services/paymentReconciliationService");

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

  const dryRun =
    !process.argv.includes("--apply");

  const webhooks = await processPendingEvents({
    limit: 50,
    dryRun
  });

  const payments = await reconcilePayments({
    limit: 50,
    dryRun
  });

  console.log(JSON.stringify({
    webhooks,
    payments
  }, null, 2));

  if (webhooks.failed || payments.failed) {
    process.exitCode = 1;
  }
}

main().catch(error => {
  console.error(
    "Reconciliation failed:",
    error.name
  );

  process.exitCode = 1;
}).finally(db.disconnectDatabase);
