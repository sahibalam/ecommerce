const assert = require("node:assert/strict");

const env = require("../src/config/env");

const {
  connectDatabase,
  disconnectDatabase
} = require("../src/config/database");

const {
  expireDue
} = require("../src/services/inventoryReservationService");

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

  const connection = await connectDatabase();

  assert.equal(
    connection.name,
    "beauty_ecommerce_dev"
  );

  const result = await expireDue({
    limit: 100,
    dryRun: true
  });

  console.log(JSON.stringify(result, null, 2));
  console.log("Reservation expiry inspection: PASS");
}

main()
  .catch(error => {
    console.error(
      "Inspection failed:",
      error.name,
      error.code || ""
    );

    process.exitCode = 1;
  })
  .finally(async () => {
    await disconnectDatabase();
  });
