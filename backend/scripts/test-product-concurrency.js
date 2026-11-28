const assert = require("node:assert/strict");
const crypto = require("node:crypto");

const env = require("../src/config/env");

const {
  connectDatabase,
  disconnectDatabase
} = require("../src/config/database");

const Product = require("../src/models/Product");
const Category = require("../src/models/Category");

const service =
  require("../src/services/productService");

const {
  isValidProductVersion
} = require("../src/utils/productVersion");

let passed = 0;

function pass(message) {
  passed += 1;
  console.log(`PASS ${passed}: ${message}`);
}

async function expectConflict(operation) {
  await assert.rejects(
    operation,
    error => {
      assert.equal(error.statusCode, 409);

      assert.equal(
        error.code,
        "PRODUCT_UPDATE_CONFLICT"
      );

      return true;
    }
  );
}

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

  pass("Development database isolation");

  const records = await Product.find({})
    .select("__v")
    .lean();

  assert.ok(
    records.every(record =>
      isValidProductVersion(record.__v)
    ),
    "Existing product has an invalid version"
  );

  pass(
    `Existing product versions valid (${records.length} records)`
  );

  const category = await Category.findOne({
    isActive: true
  }).lean();

  assert.ok(
    category,
    "An active development category is required"
  );

  const suffix =
    crypto.randomBytes(8).toString("hex");

  const sku =
    `CONCURRENCY-TEST-${suffix.toUpperCase()}`;

  const slug =
    `concurrency-test-${suffix}`;

  let productId = null;

  try {
    const created = await service.create({
      name: `Concurrency Test ${suffix}`,
      slug,
      sku,
      categoryId: category._id,
      mrp: 60000,
      sellingPrice: 49900,
      stockQuantity: 100
    });

    productId = String(created._id);

    assert.equal(created.__v, 0);

    pass("New product starts at version zero");

    const tabA =
      await service.getById(productId);

    const tabB =
      await service.getById(productId);

    assert.equal(tabA.__v, tabB.__v);

    pass("Two clients loaded identical version");

    const updated = await service.update(
      productId,
      { sellingPrice: 44900 },
      tabA.__v
    );

    assert.equal(updated.sellingPrice, 44900);

    assert.equal(
      updated.__v,
      tabA.__v + 1
    );

    pass("Matching version update accepted");

    pass("Successful mutation increments version");

    await expectConflict(() =>
      service.update(
        productId,
        {
          sellingPrice: 49900,
          stockQuantity: 150
        },
        tabB.__v
      )
    );

    pass("Stale client update rejected");

    let current =
      await service.getById(productId);

    assert.equal(current.sellingPrice, 44900);
    assert.equal(current.stockQuantity, 100);
    assert.equal(current.__v, updated.__v);

    pass("Latest data preserved after stale update");

    await expectConflict(() =>
      service.update(
        productId,
        { stockQuantity: 999 },
        current.__v + 1
      )
    );

    pass("Future version rejected");

    const simultaneousVersion = current.__v;

    const results = await Promise.allSettled([
      service.update(
        productId,
        { stockQuantity: 150 },
        simultaneousVersion
      ),

      service.update(
        productId,
        { stockQuantity: 200 },
        simultaneousVersion
      )
    ]);

    const successes = results.filter(
      result => result.status === "fulfilled"
    );

    const failures = results.filter(
      result => result.status === "rejected"
    );

    assert.equal(successes.length, 1);

    pass("Exactly one simultaneous update succeeds");

    assert.equal(failures.length, 1);

    assert.equal(
      failures[0].reason.statusCode,
      409
    );

    assert.equal(
      failures[0].reason.code,
      "PRODUCT_UPDATE_CONFLICT"
    );

    pass("Competing simultaneous update rejected");

    current = await service.getById(productId);

    assert.equal(
      current.__v,
      simultaneousVersion + 1
    );

    assert.equal(
      current.stockQuantity,
      successes[0].value.stockQuantity
    );

    assert.equal(current.sellingPrice, 44900);

    pass("Concurrent winner persisted correctly");

    await expectConflict(() =>
      service.changeStatus(
        productId,
        "archive",
        simultaneousVersion
      )
    );

    pass("Stale archive rejected");

    await expectConflict(() =>
      service.changeStatus(
        productId,
        "unpublish",
        simultaneousVersion
      )
    );

    pass("Stale unpublish rejected");

    await expectConflict(() =>
      service.remove(
        productId,
        simultaneousVersion
      )
    );

    pass("Stale deletion rejected");

    const unchanged =
      await service.getById(productId);

    assert.equal(unchanged.status, "draft");
    assert.equal(unchanged.__v, current.__v);

    pass("Rejected lifecycle operations preserve product");

    const deleted = await service.remove(
      productId,
      current.__v
    );

    assert.equal(deleted.id, productId);

    pass("Matching version deletion accepted");

    assert.equal(
      await Product.exists({ _id: productId }),
      null
    );

    pass("Deleted test product no longer exists");

  } finally {
    // Restrict emergency cleanup to the exact
    // randomly generated test fixture.
    const filter = {
      sku,
      slug,
      status: "draft",
      publishedAt: null,
      images: { $size: 0 }
    };

    if (productId) {
      filter._id = productId;
    }

    await Product.deleteOne(filter);

    assert.equal(
      await Product.exists({ sku, slug }),
      null
    );

    pass("Temporary test fixture cleanup");
  }

  console.log(`\nTOTAL SUCCESSFUL CHECKS: ${passed}`);
}

main()
  .catch(error => {
    console.error(
      "Concurrency test failed:",
      error.code || error.name,
      error.message
    );

    process.exitCode = 1;
  })
  .finally(async () => {
    await disconnectDatabase();
  });
