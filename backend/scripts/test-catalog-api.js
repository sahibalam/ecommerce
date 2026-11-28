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

const Category = require("../src/models/Category");
const Collection = require("../src/models/Collection");

const {
  hashPassword
} = require("../src/utils/adminPassword");

const {
  createRateLimitKey
} = require("../src/services/adminLoginRateLimit");

const suffix = crypto.randomBytes(8).toString("hex");
const prefix = `catalog-test-${suffix}`;

const adminId = new mongoose.Types.ObjectId();

const username = `catalog_test_${suffix}`;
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
let passed = 0;
let verified = false;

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

  if (body !== undefined) {
    req.send(body);
  }

  return req;
}

async function createCategory(label, extra = {}) {
  const response = await api("post", "/categories", {
    name: `${prefix} ${label}`,
    ...extra
  }).expect(201);

  return response.body.data.item;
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
    fullName: "Temporary Catalog Test Admin",
    passwordHash: await hashPassword(password),
    role: "owner",
    isActive: true
  });

  await api(
    "get",
    "/categories",
    undefined,
    false
  ).expect(401);

  await api(
    "get",
    "/collections",
    undefined,
    false
  ).expect(401);

  pass("Unauthorized catalog reads rejected");

  await api(
    "post",
    "/categories",
    { name: prefix },
    false
  ).expect(401);

  await api(
    "post",
    "/collections",
    { name: prefix },
    false
  ).expect(401);

  pass("Unauthorized catalog mutations rejected");

  const login = await api("post", "/auth/login", {
    username,
    password
  }, false).expect(200);

  cookies = login.headers["set-cookie"]
    .map(cookie => cookie.split(";")[0]);

  pass("Temporary admin authentication");

  await request(testApp)
    .post(base + "/categories")
    .set("Cookie", cookies)
    .send({ name: prefix })
    .expect(403);

  pass("Missing origin rejected");

  await request(testApp)
    .get(base + "/categories")
    .set("Origin", "http://localhost:5173")
    .set("Cookie", cookies)
    .expect(403);

  pass("Storefront origin rejected");

  await request(testApp)
    .post(base + "/categories")
    .set("Origin", origin)
    .set("Cookie", cookies)
    .type("form")
    .send({ name: prefix })
    .expect(415);

  pass("Non-JSON mutation rejected");

  const root = await createCategory("Root");

  assert.equal(root.slug, `${prefix}-root`);
  assert.equal(root.parentId, null);

  pass("Category creation and generated slug");

  const child = await createCategory("Child", {
    parentId: root._id
  });

  assert.equal(child.parentId, root._id);

  pass("Subcategory creation");

  await api("post", "/categories", {
    name: `${prefix} Duplicate`,
    slug: root.slug
  }).expect(409);

  pass("Duplicate category slug rejected");

  await api("post", "/categories", {
    name: `${prefix} Invalid Parent`,
    parentId: String(new mongoose.Types.ObjectId())
  }).expect(404);

  pass("Missing parent rejected");

  await api("post", "/categories", {
    name: `${prefix} Third Level`,
    parentId: child._id
  }).expect(400);

  pass("Third-level category rejected");

  await api("patch", `/categories/${root._id}`, {
    parentId: root._id
  }).expect(400);

  pass("Self-parent rejected");

  await api("patch", `/categories/${root._id}`, {
    parentId: child._id
  }).expect(400);

  pass("Circular category relationship rejected");

  const other = await createCategory("Other");

  await api("patch", `/categories/${root._id}`, {
    parentId: other._id
  }).expect(409);

  pass("Parent with children cannot become subcategory");

  await api("delete", `/categories/${root._id}`, {})
    .expect(409);

  pass("Parent deletion with children rejected");

  const detail = await api(
    "get",
    `/categories/${child._id}`
  ).expect(200);

  assert.equal(
    detail.body.data.item.parentId._id,
    root._id
  );

  pass("Category details and populated parent");

  const updated = await api(
    "patch",
    `/categories/${root._id}`,
    {
      name: `${prefix} Renamed`,
      displayOrder: 5
    }
  ).expect(200);

  assert.equal(updated.body.data.item.slug, root.slug);
  assert.equal(updated.body.data.item.displayOrder, 5);

  pass("Category update preserves existing slug");

  const list = await api(
    "get",
    `/categories?search=${prefix}&page=1&limit=2`
  ).expect(200);

  assert.equal(list.body.data.items.length, 2);
  assert.equal(list.body.data.pagination.total, 3);

  assert.equal(
    list.body.data.pagination.totalPages,
    2
  );

  pass("Category search and pagination");

  const roots = await api(
    "get",
    `/categories?search=${prefix}&parentId=root`
  ).expect(200);

  assert.equal(roots.body.data.pagination.total, 2);

  pass("Root category filtering");

  await api("patch", `/categories/${child._id}`, {
    isActive: false
  }).expect(200);

  const inactive = await api(
    "get",
    `/categories?search=${prefix}&status=inactive`
  ).expect(200);

  assert.equal(inactive.body.data.pagination.total, 1);
  assert.equal(inactive.body.data.items[0]._id, child._id);

  pass("Category status filtering");

  await api("get", "/categories/invalid-id")
    .expect(400);

  await api(
    "get",
    `/categories/${new mongoose.Types.ObjectId()}`
  ).expect(404);

  pass("Invalid and missing IDs rejected");

  await api("patch", `/categories/${root._id}`, {
    unknownField: true
  }).expect(400);

  await api("get", "/categories?limit=1000")
    .expect(400);

  pass("Strict request validation");

  const literalSearch = await api(
    "get",
    "/categories?search=%2E%2A"
  ).expect(200);

  assert.ok(
    literalSearch.body.data.items.every(item =>
      item.name.includes(".*") ||
      item.slug.includes(".*")
    )
  );

  pass("Search regex characters escaped");

  const collection = (
    await api("post", "/collections", {
      name: `${prefix} Best Sellers`,
      isFeatured: true
    }).expect(201)
  ).body.data.item;

  assert.equal(collection.isFeatured, true);

  pass("Collection creation");

  await api("post", "/collections", {
    name: `${prefix} Duplicate`,
    slug: collection.slug
  }).expect(409);

  pass("Duplicate collection slug rejected");

  const featured = await api(
    "get",
    `/collections?search=${prefix}&featured=true`
  ).expect(200);

  assert.equal(featured.body.data.pagination.total, 1);

  pass("Featured collection filtering");

  await api(
    "patch",
    `/collections/${collection._id}`,
    {
      isActive: false,
      isFeatured: false
    }
  ).expect(200);

  const collectionDetail = await api(
    "get",
    `/collections/${collection._id}`
  ).expect(200);

  assert.equal(
    collectionDetail.body.data.item.isActive,
    false
  );

  assert.equal(
    collectionDetail.body.data.item.isFeatured,
    false
  );

  pass("Collection update and details");

  const inactiveCollections = await api(
    "get",
    `/collections?search=${prefix}&status=inactive`
  ).expect(200);

  assert.equal(
    inactiveCollections.body.data.pagination.total,
    1
  );

  pass("Collection status filtering");

  await api(
    "delete",
    `/collections/${collection._id}`,
    {}
  ).expect(200);

  await api(
    "get",
    `/collections/${collection._id}`
  ).expect(404);

  pass("Collection deletion");

  const first = await createCategory("Concurrent A");
  const second = await createCategory("Concurrent B");

  const concurrent = await Promise.all([
    api("patch", `/categories/${first._id}`, {
      parentId: second._id
    }),

    api("patch", `/categories/${second._id}`, {
      parentId: first._id
    })
  ]);

  const statuses = concurrent
    .map(response => response.status)
    .sort((a, b) => a - b);

  assert.equal(statuses[0], 200);
  assert.ok([400, 409].includes(statuses[1]));

  const concurrentRecords = await Category.find({
    _id: { $in: [first._id, second._id] }
  }).lean();

  assert.equal(
    concurrentRecords.filter(item => item.parentId).length,
    1
  );

  pass("Concurrent circular relationship prevented");

  const raceRoot = await createCategory("Race Root");

  const race = await Promise.all([
    api("post", "/categories", {
      name: `${prefix} Race Child`,
      parentId: raceRoot._id
    }),

    api("delete", `/categories/${raceRoot._id}`, {})
  ]);

  if (race[0].status === 201) {
    assert.equal(race[1].status, 409);
    assert.ok(await Category.findById(raceRoot._id));
  } else {
    assert.equal(race[0].status, 404);
    assert.equal(race[1].status, 200);

    assert.equal(
      await Category.countDocuments({
        parentId: raceRoot._id
      }),
      0
    );
  }

  pass("Concurrent parent deletion cannot orphan child");

  await api(
    "delete",
    `/categories/${child._id}`,
    {}
  ).expect(200);

  await api(
    "delete",
    `/categories/${root._id}`,
    {}
  ).expect(200);

  pass("Child and parent deletion");

  await api("post", "/auth/logout", {})
    .expect(200);

  await api("get", "/categories")
    .expect(401);

  pass("Revoked session cannot access catalog");

  console.log(`\nCatalog API Tests: ${passed} PASS`);
}

main()
  .catch(error => {
    console.error(
      "Catalog API Test Failed:",
      error.name,
      error.code || ""
    );

    if (error.stack) {
      console.error(
        error.stack.split("\n").find(
          line => line.includes("test-catalog-api.js")
        )
      );
    }

    process.exitCode = 1;
  })
  .finally(async () => {
    try {
      if (verified) {
        const filter = {
          name: {
            $regex: "^" + prefix + " "
          }
        };

        await Category.deleteMany(filter);
        await Collection.deleteMany(filter);

        await AdminSession.deleteMany({ adminId });

        await Admin.deleteOne({
          _id: adminId,
          username
        });

        await AdminLoginAttempt.deleteMany({
          key: { $in: rateKeys }
        });

        assert.equal(
          await Category.countDocuments(filter),
          0
        );

        assert.equal(
          await Collection.countDocuments(filter),
          0
        );

        assert.equal(
          await AdminSession.countDocuments({ adminId }),
          0
        );

        assert.equal(
          await Admin.countDocuments({ _id: adminId }),
          0
        );

        console.log("Temporary Test Data Cleanup: PASS");
      }
    } finally {
      await db.disconnectDatabase();
    }
  });
