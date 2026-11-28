const assert = require("node:assert/strict");
const mongoose = require("mongoose");
const { randomUUID } = require("node:crypto");

const env = require("../src/config/env");

const {
  connectDatabase,
  disconnectDatabase
} = require("../src/config/database");

const Product = require("../src/models/Product");
const Category = require("../src/models/Category");
const Collection = require("../src/models/Collection");

const {
  withCatalogTransaction
} = require("../src/services/catalogTransaction");

const suffix = randomUUID();

const categoryId = new mongoose.Types.ObjectId();
const collectionId = new mongoose.Types.ObjectId();

const productIds = Array.from(
  { length: 4 },
  () => new mongoose.Types.ObjectId()
);

let safeDatabase = false;
let passed = 0;

function pass(message) {
  passed += 1;
  console.log("PASS:", message);
}

function fixture(overrides = {}) {
  return {
    name: "Temporary Product Test",
    slug: `test-product-${suffix}`,
    sku: `TEST-${suffix}`,
    categoryId,
    collectionIds: [collectionId],
    mrp: 69900,
    sellingPrice: 49900,
    costPrice: 25000,
    stockQuantity: 100,
    ...overrides
  };
}

async function cleanup() {
  if (!safeDatabase) return;

  await withCatalogTransaction(async session => {
    await Product.deleteMany({
      _id: { $in: productIds }
    }, { session });

    await Collection.deleteOne({
      _id: collectionId
    }, { session });

    await Category.deleteOne({
      _id: categoryId
    }, { session });
  });
}

async function main() {
  assert.equal(env.NODE_ENV, "development");
  assert.equal(env.MONGODB_DB_NAME, "beauty_ecommerce_dev");

  assert.equal(
    new URL(env.MONGODB_URI).username,
    "beauty_ecommerce_dev_user"
  );

  const connection = await connectDatabase();

  assert.equal(connection.name, "beauty_ecommerce_dev");

  safeDatabase = true;

  const before = await Product.countDocuments();

  await withCatalogTransaction(async session => {
    await new Category({
      _id: categoryId,
      name: "Temporary Product Category",
      slug: `test-category-${suffix}`
    }).save({ session });

    await new Collection({
      _id: collectionId,
      name: "Temporary Product Collection",
      slug: `test-collection-${suffix}`
    }).save({ session });

    await new Product(fixture({
      _id: productIds[0]
    })).save({ session });
  });

  pass("Product creation inside catalog transaction");

  const product = await Product
    .findById(productIds[0])
    .populate("categoryId", "name")
    .populate("collectionIds", "name")
    .lean();

  assert.ok(product);
  assert.equal(product.status, "draft");
  assert.equal(product.mrp, 69900);
  assert.equal(product.sellingPrice, 49900);
  assert.equal(product.stockQuantity, 100);

  pass("Product fields persisted correctly");

  assert.equal(
    String(product.categoryId._id),
    String(categoryId)
  );

  assert.equal(
    String(product.collectionIds[0]._id),
    String(collectionId)
  );

  pass("Category and collection references populated");

  assert.equal(
    Object.hasOwn(product, "costPrice"),
    false
  );

  pass("Cost price hidden from default query");

  const privateProduct = await Product
    .findById(productIds[0])
    .select("+costPrice")
    .lean();

  assert.equal(privateProduct.costPrice, 25000);

  pass("Explicit cost price selection works");

  await assert.rejects(
    withCatalogTransaction(async session => {
      await new Product(fixture({
        _id: productIds[1],
        slug: `duplicate-sku-${suffix}`
      })).save({ session });
    }),
    error => error.code === 11000
  );

  pass("Duplicate SKU rejected by database");

  await assert.rejects(
    withCatalogTransaction(async session => {
      await new Product(fixture({
        _id: productIds[2],
        sku: `OTHER-${suffix}`
      })).save({ session });
    }),
    error => error.code === 11000
  );

  pass("Duplicate slug rejected by database");

  await withCatalogTransaction(async session => {
    const document = await Product
      .findById(productIds[0])
      .session(session);

    document.sellingPrice = 44900;
    document.stockQuantity = 80;

    await document.save({ session });
  });

  const updated = await Product
    .findById(productIds[0])
    .lean();

  assert.equal(updated.sellingPrice, 44900);
  assert.equal(updated.stockQuantity, 80);

  pass("Product pricing and inventory update");

  const categoryProducts = await Product.find({
    categoryId,
    status: "draft"
  }).lean();

  assert.equal(categoryProducts.length, 1);

  pass("Category product lookup");

  const collectionProducts = await Product.find({
    collectionIds: collectionId
  }).lean();

  assert.equal(collectionProducts.length, 1);

  pass("Collection product lookup");

  await assert.rejects(
    withCatalogTransaction(async session => {
      await new Product(fixture({
        _id: productIds[3],
        slug: `rollback-${suffix}`,
        sku: `ROLLBACK-${suffix}`
      })).save({ session });

      throw new Error("Intentional product rollback");
    }),
    /Intentional product rollback/
  );

  assert.equal(
    await Product.exists({ _id: productIds[3] }),
    null
  );

  pass("Product transaction rollback verified");

  assert.equal(
    await Product.exists({
      _id: productIds[0],
      status: "published"
    }),
    null
  );

  pass("Draft excluded from published product query");

  await cleanup();

  assert.equal(
    await Product.countDocuments({
      _id: { $in: productIds }
    }),
    0
  );

  assert.equal(
    await Category.exists({ _id: categoryId }),
    null
  );

  assert.equal(
    await Collection.exists({ _id: collectionId }),
    null
  );

  assert.equal(await Product.countDocuments(), before);

  pass("Temporary fixtures removed");

  console.log(`\nProduct Database Tests: ${passed} PASS`);
}

main()
  .catch(error => {
    console.error(
      "Product database test failed:",
      error.name,
      error.code || ""
    );

    process.exitCode = 1;
  })
  .finally(async () => {
    try {
      await cleanup();
    } catch (error) {
      console.error("Temporary fixture cleanup failed:", error.name);
      process.exitCode = 1;
    } finally {
      await disconnectDatabase();
    }
  });
