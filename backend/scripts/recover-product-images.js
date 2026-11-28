const assert = require("node:assert/strict");

const env = require("../src/config/env");

const {
  connectDatabase,
  disconnectDatabase
} = require("../src/config/database");

const {
  getStorageConfig,
  getS3Client
} = require("../src/config/storage");

const {
  STSClient,
  GetCallerIdentityCommand
} = require("@aws-sdk/client-sts");

const {
  fromIni
} = require("@aws-sdk/credential-providers");

const {
  runRecovery
} = require("../src/services/imageRecoveryService");

async function run() {
  assert.equal(env.NODE_ENV, "development");

  assert.equal(
    env.MONGODB_DB_NAME,
    "beauty_ecommerce_dev"
  );

  assert.equal(
    new URL(env.MONGODB_URI).username,
    "beauty_ecommerce_dev_user"
  );

  const config = getStorageConfig();

  assert.equal(config.enabled, true);
  assert.equal(config.profile, "beauty-ecommerce");

  assert.equal(
    config.bucket,
    "beauty-ecommerce-dev-assets-631292869783"
  );

  const args = process.argv.slice(2);

  assert.ok(
    args.every(arg => arg === "--apply") &&
    args.length <= 1,
    "Unsupported recovery argument"
  );

  const dryRun = !args.includes("--apply");

  const sts = new STSClient({
    region: config.region,
    credentials: fromIni({
      profile: config.profile
    })
  });

  try {
    const identity = await sts.send(
      new GetCallerIdentityCommand({})
    );

    assert.equal(identity.Account, "631292869783");

    assert.equal(
      identity.Arn,
      "arn:aws:iam::631292869783:user/beauty-ecommerce/BeautyEcommerceLocalDevelopment"
    );

    console.log("Development AWS identity: PASS");

    const connection = await connectDatabase();

    assert.equal(
      connection.name,
      "beauty_ecommerce_dev"
    );

    console.log(
      dryRun ? "Mode: DRY RUN" : "Mode: APPLY"
    );

    const result = await runRecovery({
      limit: 20,
      dryRun
    });

    console.log(
      JSON.stringify(result, null, 2)
    );

    if (result.errors > 0) {
      process.exitCode = 1;
    }
  } finally {
    sts.destroy();

    if (!dryRun) {
      getS3Client().destroy();
    }

    await disconnectDatabase();
  }
}

run().catch(error => {
  console.error(
    "Image recovery failed:",
    error.name
  );

  process.exitCode = 1;
});
