const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const mongoose = require("mongoose");
const request = require("supertest");
const express = require("express");

const env = require("../src/config/env");
const db = require("../src/config/database");
const app = require("../src/app");

const Admin = require("../src/models/Admin");
const AdminSession = require("../src/models/AdminSession");
const AdminLoginAttempt = require("../src/models/AdminLoginAttempt");

const Product = require("../src/models/Product");
const Category = require("../src/models/Category");
const Collection = require("../src/models/Collection");

const { hashPassword } = require("../src/utils/adminPassword");

const {
  createRateLimitKey
} = require("../src/services/adminLoginRateLimit");

const {
  withCatalogTransaction
} = require("../src/services/catalogTransaction");

const suffix = crypto.randomBytes(8).toString("hex");
const prefix = `product-test-${suffix}`;

const adminId = new mongoose.Types.ObjectId();
const username = `product_test_${suffix}`;
const password = crypto.randomBytes(24).toString("hex");

const origin = "http://localhost:5174";
const base = `/api/${env.API_VERSION}/admin`;

const clientIp = "2001:db8:" + Array.from(
  { length: 6 },
  () => crypto.randomBytes(2).toString("hex")
).join(":");

const rateKeys = [
  createRateLimitKey("username", username),
  createRateLimitKey("ip", clientIp)
];

const testApp = express();

testApp.use((req, res, next) => {
  req.apiGateway = {
    event: {
      requestContext: {
        http: { sourceIp: clientIp }
      }
    }
  };

  next();
});

testApp.use(app);

let cookies;
let verified = false;
let passed = 0;

const productFilter = {
  sku: {
    $regex: "^TEST-" + suffix.toUpperCase() + "-"
  }
};

const catalogFilter = {
  name: { $regex: "^" + prefix + " " }
};

function pass(message) {
  passed++;
  console.log("PASS:", message);
}

function api(method, path, body, authenticated = true) {
  const req = request(testApp)[method](base + path)
    .set("Origin", origin);

  if (authenticated && cookies) {
    req.set("Cookie", cookies);
  }

  if (body !== undefined) req.send(body);

  return req;
}

async function category(label) {
  const response = await api("post", "/categories", {
    name: `${prefix} ${label}`
  }).expect(201);

  return response.body.data.item;
}

async function collection(label) {
  const response = await api("post", "/collections", {
    name: `${prefix} ${label}`
  }).expect(201);

  return response.body.data.item;
}

function fixture(categoryId, collectionId, label = "one") {
  return {
    name: `${prefix} ${label}`,
    sku: `TEST-${suffix}-${label}`,
    categoryId,
    collectionIds: collectionId ? [collectionId] : [],
    mrp: 69900,
    sellingPrice: 49900,
    costPrice: 25000,
    stockQuantity: 100,
    netQuantity: "30 ml",
    description: "Temporary test product",
    gstRate: 18
  };
}

async function main() {
  assert.equal(env.NODE_ENV, "development");
  assert.equal(env.MONGODB_DB_NAME, "beauty_ecommerce_dev");

  assert.equal(
    new URL(env.MONGODB_URI).username,
    "beauty_ecommerce_dev_user"
  );

  const connection = await db.connectDatabase();

  assert.equal(connection.name, "beauty_ecommerce_dev");

  verified = true;

  await Admin.create({
    _id: adminId,
    username,
    email: username + "@example.test",
    fullName: "Temporary Product Test Admin",
    passwordHash: await hashPassword(password),
    role: "owner",
    isActive: true
  });

  await api("get", "/products", undefined, false)
    .expect(401);

  pass("Unauthorized product read rejected");

  await api("post", "/products", {}, false)
    .expect(401);

  pass("Unauthorized product mutation rejected");

  const login = await api("post", "/auth/login", {
    username,
    password
  }, false).expect(200);

  cookies = login.headers["set-cookie"]
    .map(cookie => cookie.split(";")[0]);

  pass("Temporary admin authenticated");

  await request(testApp)
    .post(base + "/products")
    .set("Cookie", cookies)
    .send({})
    .expect(403);

  pass("Missing origin rejected");

  await request(testApp)
    .get(base + "/products")
    .set("Origin", "http://localhost:5173")
    .set("Cookie", cookies)
    .expect(403);

  pass("Storefront origin rejected");

  await request(testApp)
    .post(base + "/products")
    .set("Origin", origin)
    .set("Cookie", cookies)
    .type("form")
    .send({ name: "Invalid" })
    .expect(415);

  pass("Non-JSON mutation rejected");

  const cat = await category("Category");
  const col = await collection("Collection");

  const input = fixture(cat._id, col._id);

  const created = await api(
    "post", "/products", input
  ).expect(201);

  const item = created.body.data.item;
  const path = `/products/${item._id}`;

  assert.equal(item.status, "draft");
  assert.equal(item.slug, `${prefix}-one`);
  assert.equal(item.sku, input.sku.toUpperCase());
  assert.equal(item.sellingPrice, 49900);

  pass("Draft product creation");

  const detail = await api("get", path).expect(200);

  assert.equal(detail.body.data.item.costPrice, 25000);
  assert.equal(detail.body.data.item.categoryId._id, cat._id);
  assert.equal(
    detail.body.data.item.collectionIds[0]._id,
    col._id
  );

  assert.match(detail.headers["cache-control"], /no-store/);

  pass("Product detail and authorized cost price access");

  const list = await api(
    "get",
    `/products?search=${prefix}&limit=10&status=draft`
  ).expect(200);

  assert.equal(list.body.data.pagination.total, 1);
  assert.equal(list.body.data.items[0]._id, item._id);

  assert.equal(
    Object.hasOwn(list.body.data.items[0], "costPrice"),
    false
  );

  pass("Product list search and cost price exclusion");

  const filtered = await api(
    "get",
    `/products?categoryId=${cat._id}&collectionId=${col._id}`
  ).expect(200);

  assert.equal(filtered.body.data.pagination.total, 1);

  pass("Category and collection filters");

  const updated = await api("patch", path, {
    name: `${prefix} updated`,
    sellingPrice: 44900,
    stockQuantity: 80,
    isFeatured: true
  }).expect(200);

  assert.equal(updated.body.data.item.sellingPrice, 44900);
  assert.equal(updated.body.data.item.stockQuantity, 80);
  assert.equal(updated.body.data.item.slug, item.slug);

  pass("Product update preserves existing slug");

  const featured = await api(
    "get",
    `/products?search=${prefix}&featured=true&sortBy=sellingPrice`
  ).expect(200);

  assert.equal(featured.body.data.pagination.total, 1);

  pass("Featured product filter and price sorting");

  const duplicateSku = await api("post", "/products", {
    ...input,
    name: `${prefix} duplicate sku`
  }).expect(409);

  assert.equal(
    duplicateSku.body.code,
    "PRODUCT_SKU_EXISTS"
  );

  pass("Duplicate SKU rejected");

  const duplicateSlug = await api("post", "/products", {
    ...fixture(cat._id, col._id, "duplicate"),
    slug: item.slug
  }).expect(409);

  assert.equal(
    duplicateSlug.body.code,
    "PRODUCT_SLUG_EXISTS"
  );

  pass("Duplicate slug rejected");

  await api("patch", path, {
    sellingPrice: 999999
  }).expect(400);

  pass("Merged pricing validation");

  await api("patch", path, {
    stockQuantity: null
  }).expect(400);

  pass("Null inventory rejected");

  await api("patch", path, {
    status: "published"
  }).expect(400);

  pass("Direct status modification rejected");

  await api("patch", path, {
    images: [{
      key: "products/unverified.webp",
      isPrimary: true
    }]
  }).expect(400);

  pass("Unverified image assignment rejected");

  await api("post", "/products", {
    ...input,
    categoryId: "invalid"
  }).expect(400);

  pass("Invalid category ID rejected");

  const missingId = new mongoose.Types.ObjectId().toString();

  await api("post", "/products", {
    ...fixture(missingId, col._id, "missing-category")
  }).expect(404);

  pass("Nonexistent category rejected");

  await api("post", "/products", {
    ...fixture(cat._id, missingId, "missing-collection")
  }).expect(404);

  pass("Nonexistent collection rejected");

  await api("get", "/products/invalid").expect(400);
  await api("get", `/products/${missingId}`).expect(404);

  pass("Invalid and missing product IDs rejected");

  await api("get", "/products?limit=101").expect(400);

  pass("Invalid pagination rejected");

  const escaped = await api(
    "get",
    "/products?search=" + encodeURIComponent(".*")
  ).expect(200);

  assert.ok(
    !escaped.body.data.items.some(
      product => product._id === item._id
    )
  );

  pass("Search regex characters escaped");

  const categoryDelete = await api(
    "delete",
    `/categories/${cat._id}`,
    {}
  ).expect(409);

  assert.equal(
    categoryDelete.body.code,
    "CATEGORY_HAS_PRODUCTS"
  );

  pass("Linked category deletion blocked");

  const collectionDelete = await api(
    "delete",
    `/collections/${col._id}`,
    {}
  ).expect(409);

  assert.equal(
    collectionDelete.body.code,
    "COLLECTION_HAS_PRODUCTS"
  );

  pass("Linked collection deletion blocked");

  const publish = await api(
    "post", path + "/publish", {}
  ).expect(409);

  assert.equal(
    publish.body.code,
    "PRODUCT_IMAGES_REQUIRED"
  );

  pass("Publishing without verified images rejected");

  await api("post", path + "/unpublish", {})
    .expect(409);

  pass("Invalid lifecycle transition rejected");

  const raceCategory = await category("Race");

  const [createRace, deleteRace] = await Promise.all([
    api(
      "post",
      "/products",
      fixture(raceCategory._id, null, "race")
    ),
    api(
      "delete",
      `/categories/${raceCategory._id}`,
      {}
    )
  ]);

  const createWon =
    createRace.status === 201 &&
    deleteRace.status === 409;

  const deleteWon =
    createRace.status === 404 &&
    deleteRace.status === 200;

  assert.ok(createWon || deleteWon);

  const raceProduct = await Product.findOne({
    sku: `TEST-${suffix}-race`.toUpperCase()
  });

  if (raceProduct) {
    assert.ok(await Category.exists({
      _id: raceProduct.categoryId
    }));
  }

  pass("Concurrent category deletion cannot orphan product");

  const raceCollection = await collection("Race");

  const [createCollectionRace, deleteCollectionRace] =
    await Promise.all([
      api(
        "post",
        "/products",
        fixture(cat._id, raceCollection._id, "collection-race")
      ),
      api(
        "delete",
        `/collections/${raceCollection._id}`,
        {}
      )
    ]);

  assert.ok(
    (
      createCollectionRace.status === 201 &&
      deleteCollectionRace.status === 409
    ) ||
    (
      createCollectionRace.status === 404 &&
      deleteCollectionRace.status === 200
    )
  );

  const collectionRaceProduct = await Product.findOne({
    sku: `TEST-${suffix}-collection-race`.toUpperCase()
  });

  if (collectionRaceProduct) {
    assert.ok(await Collection.exists({
      _id: raceCollection._id
    }));
  }

  pass("Concurrent collection deletion cannot orphan product");

  await api("delete", path, {}).expect(200);

  assert.equal(
    await Product.exists({ _id: item._id }),
    null
  );

  pass("Eligible draft deletion");

  const archivedFixture = await api(
    "post",
    "/products",
    fixture(cat._id, col._id, "archive")
  ).expect(201);

  const archivePath =
    `/products/${archivedFixture.body.data.item._id}`;

  const archived = await api(
    "post", archivePath + "/archive", {}
  ).expect(200);

  assert.equal(archived.body.data.item.status, "archived");

  pass("Product archiving");

  await api("patch", archivePath, {
    name: "Not allowed"
  }).expect(409);

  await api("delete", archivePath, {}).expect(409);

  pass("Archived product modification and deletion blocked");

  // Seed publishing history directly for a lifecycle test.
  // This does not upload or verify an actual S3 object.
  const historicalId = await withCatalogTransaction(
    async session => {
      const document = new Product({
        ...fixture(cat._id, col._id, "historical"),
        slug: `${prefix}-historical`,
        status: "published",
        publishedAt: new Date(),
        images: [{
          key: `products/test/${suffix}.webp`,
          isPrimary: true
        }]
      });

      await document.save({ session });

      return String(document._id);
    }
  );

  const historicalPath = `/products/${historicalId}`;

  const unpublished = await api(
    "post",
    historicalPath + "/unpublish",
    {}
  ).expect(200);

  assert.equal(
    unpublished.body.data.item.status,
    "draft"
  );

  assert.ok(unpublished.body.data.item.publishedAt);

  await api("delete", historicalPath, {}).expect(409);

  pass("Unpublishing preserves history and prevents deletion");

  await api("post", "/auth/logout", {}).expect(200);
  await api("get", "/products").expect(401);

  pass("Revoked session cannot access products");

  console.log(`\nProduct API Tests: ${passed} PASS`);
}

async function cleanup() {
  if (!verified) return;

  await withCatalogTransaction(async session => {
    await Product.deleteMany(productFilter, { session });
    await Category.deleteMany(catalogFilter, { session });
    await Collection.deleteMany(catalogFilter, { session });
  });

  await AdminSession.deleteMany({ adminId });

  await Admin.deleteOne({
    _id: adminId,
    username
  });

  await AdminLoginAttempt.deleteMany({
    key: { $in: rateKeys }
  });

  assert.equal(await Product.countDocuments(productFilter), 0);
  assert.equal(await Category.countDocuments(catalogFilter), 0);
  assert.equal(await Collection.countDocuments(catalogFilter), 0);
  assert.equal(await AdminSession.countDocuments({ adminId }), 0);
  assert.equal(await Admin.countDocuments({ _id: adminId }), 0);
  assert.equal(await AdminLoginAttempt.countDocuments({
    key: { $in: rateKeys }
  }), 0);

  console.log("Temporary Test Data Cleanup: PASS");
}

main()
  .catch(error => {
    console.error(
      "Product API Test Failed:",
      error.name,
      error.code || ""
    );

    if (error.stack) {
      console.error(
        error.stack.split("\n").find(
          line => line.includes("test-product-api.js")
        )
      );
    }

    process.exitCode = 1;
  })
  .finally(async () => {
    try {
      await cleanup();
    } catch (error) {
      console.error("Cleanup failed:", error.name);
      process.exitCode = 1;
    } finally {
      await db.disconnectDatabase();
    }
  });
