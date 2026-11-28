const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const mongoose = require("mongoose");

const env = require("../src/config/env");

const {
  connectDatabase,
  disconnectDatabase
} = require("../src/config/database");

const Category = require("../src/models/Category");
const Collection = require("../src/models/Collection");

const suffix = randomUUID();
const rootId = new mongoose.Types.ObjectId();
const childId = new mongoose.Types.ObjectId();
const collectionId = new mongoose.Types.ObjectId();
const duplicateCategoryId = new mongoose.Types.ObjectId();
const duplicateCollectionId = new mongoose.Types.ObjectId();

let databaseVerified = false;
let passed = 0;

function pass(message) {
  passed++;
  console.log("PASS:", message);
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

  databaseVerified = true;

  const categoryCount = await Category.countDocuments();
  const collectionCount = await Collection.countDocuments();

  const root = await Category.create({
    _id: rootId,
    name: "Temporary Test Category",
    slug: `test-category-${suffix}`
  });

  assert.equal(root.parentId, null);
  assert.equal(root.isActive, true);

  pass("Root category creation");

  const child = await Category.create({
    _id: childId,
    name: "Temporary Test Subcategory",
    slug: `test-subcategory-${suffix}`,
    parentId: rootId
  });

  assert.equal(String(child.parentId), String(rootId));

  pass("Subcategory creation");

  const populated = await Category
    .findById(childId)
    .populate("parentId");

  assert.equal(
    String(populated.parentId._id),
    String(rootId)
  );

  pass("Parent category relationship");

  await assert.rejects(
    Category.create({
      _id: duplicateCategoryId,
      name: "Duplicate Test Category",
      slug: root.slug
    }),
    error => error.code === 11000
  );

  pass("Duplicate category slug rejected");

  const updated = await Category.findByIdAndUpdate(
    rootId,
    {
      $set: {
        description: "Updated test description",
        displayOrder: 10
      }
    },
    {
      returnDocument: "after",
      runValidators: true
    }
  );

  assert.equal(updated.displayOrder, 10);
  assert.equal(
    updated.description,
    "Updated test description"
  );

  pass("Category update");

  const collection = await Collection.create({
    _id: collectionId,
    name: "Temporary Test Collection",
    slug: `test-collection-${suffix}`,
    isFeatured: true
  });

  assert.equal(collection.isFeatured, true);
  assert.equal(collection.isActive, true);

  pass("Collection creation");

  await assert.rejects(
    Collection.create({
      _id: duplicateCollectionId,
      name: "Duplicate Test Collection",
      slug: collection.slug
    }),
    error => error.code === 11000
  );

  pass("Duplicate collection slug rejected");

  const featured = await Collection.findOne({
    _id: collectionId,
    isActive: true,
    isFeatured: true
  });

  assert.ok(featured);

  pass("Featured collection query");

  await Collection.updateOne(
    { _id: collectionId },
    { $set: { isActive: false } },
    { runValidators: true }
  );

  const activeCollection = await Collection.findOne({
    _id: collectionId,
    isActive: true
  });

  assert.equal(activeCollection, null);

  pass("Inactive collection excluded from active query");

  await Category.deleteOne({ _id: childId });
  await Category.deleteOne({ _id: rootId });
  await Collection.deleteOne({ _id: collectionId });

  assert.equal(
    await Category.countDocuments(),
    categoryCount
  );

  assert.equal(
    await Collection.countDocuments(),
    collectionCount
  );

  pass("Test records removed and original counts preserved");

  console.log(`\nCatalog Database Tests: ${passed}/10 PASS`);
}

main()
  .catch(error => {
    console.error(
      "Catalog test failed:",
      error.name,
      error.code || ""
    );

    process.exitCode = 1;
  })
  .finally(async () => {
    try {
      if (databaseVerified) {
        await Category.deleteMany({
          _id: {
            $in: [childId, rootId, duplicateCategoryId]
          }
        });

        await Collection.deleteMany({
          _id: {
            $in: [collectionId, duplicateCollectionId]
          }
        });
      }
    } finally {
      await disconnectDatabase();
    }
  });
