const Cleanup =
  require("../src/models/ProductImageCleanup");

const recovery =
  require("../src/services/imageRecoveryService");

const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const mongoose = require("mongoose");
const request = require("supertest");
const sharp = require("sharp");
const bcrypt = require("bcryptjs");

const env = require("../src/config/env");
const app = require("../src/app");

const {
  connectDatabase,
  disconnectDatabase
} = require("../src/config/database");

const {
  getStorageConfig,
  getS3Client
} = require("../src/config/storage");

const {
  withCatalogTransaction
} = require("../src/services/catalogTransaction");

const {
  STSClient,
  GetCallerIdentityCommand
} = require("@aws-sdk/client-sts");

const {
  fromIni
} = require("@aws-sdk/credential-providers");

const Admin = require("../src/models/Admin");
const AdminSession = require("../src/models/AdminSession");
const Product = require("../src/models/Product");
const Category = require("../src/models/Category");

const Upload =
  require("../src/models/ProductImageUpload");

const storage =
  require("../src/services/storageService");

const suffix = crypto.randomBytes(8).toString("hex");

const prefix = `image-api-test-${suffix}`;

const origin = "http://localhost:5174";

const base = "/api/v1/admin";

const adminIds = [
  new mongoose.Types.ObjectId(),
  new mongoose.Types.ObjectId()
];

const categoryId = new mongoose.Types.ObjectId();

const productIds = Array.from(
  { length: 5 },
  () => new mongoose.Types.ObjectId()
);

const [productId, otherProductId, limitProductId,
  expiredProductId, archiveProductId] = productIds;

const testKeys = new Set();

let passed = 0;
let connected = false;
let sts;

function pass(message) {
  passed++;
  console.log("PASS:", message);
}

function expectStatus(response, status, code) {
  assert.equal(
    response.status,
    status,
    `Expected HTTP ${status}, received ${response.status}; code: ${response.body?.code || "none"}`
  );

  if (code) {
    assert.equal(response.body.code, code);
  }
}

function imagePath(id, action = "") {
  return `${base}/products/${id}/images${action}`;
}

const {
  createIsolatedTestApp
} = require("./helpers/isolatedTestApp");

const {
  testApp,
  clientIp: isolatedClientIp
} = createIsolatedTestApp(app);

console.log(
  "Isolated test client IP:",
  isolatedClientIp
);

function api(method, path, cookies, body) {
  let req = request(testApp)[method](path)
    .set("Origin", origin);

  if (cookies) {
    req = req.set("Cookie", cookies);
  }

  if (body !== undefined) {
    req = req
      .set("Content-Type", "application/json")
      .send(body);
  }

  return req;
}

async function createAdmin(index) {
  const username = `imgtest_${suffix}_${index}`;

  const password =
    crypto.randomBytes(24).toString("hex");

  await Admin.create({
    _id: adminIds[index],
    username,
    email: `${username}@example.invalid`,
    fullName: "Image API Test Admin",
    passwordHash: await bcrypt.hash(password, 12),
    role: "owner",
    isActive: true
  });

  const response = await api(
    "post",
    `${base}/auth/login`,
    null,
    { username, password }
  );

  expectStatus(response, 200);

  const cookies = response.headers["set-cookie"]
    .map(cookie => cookie.split(";")[0])
    .join("; ");

  assert.ok(cookies.includes("admin_access_token="));

  return cookies;
}

async function reserve(id, cookies, buffer) {
  const response = await api(
    "post",
    imagePath(id, "/upload-request"),
    cookies,
    {
      contentType: "image/png",
      size: buffer.length
    }
  );

  if (response.status === 201) {
    const record = await Upload.findById(
      response.body.data.uploadId
    ).lean();

    assert.ok(record);

    testKeys.add(record.pendingKey);
    testKeys.add(record.finalKey);
  }

  return response;
}

async function sendToS3(permission, buffer) {
  const form = new FormData();

  for (const [key, value] of Object.entries(
    permission.fields
  )) {
    form.append(key, value);
  }

  form.append(
    "file",
    new Blob([buffer], { type: "image/png" }),
    "test.png"
  );

  const response = await fetch(permission.url, {
    method: "POST",
    body: form,
    signal: AbortSignal.timeout(30000),
    redirect: "error"
  });

  await response.text();

  assert.ok(
    [200, 201, 204].includes(response.status),
    `S3 upload failed: HTTP ${response.status}`
  );
}

function confirm(id, cookies, uploadId) {
  return api(
    "post",
    imagePath(id, "/confirm"),
    cookies,
    {
      uploadId,
      altText: "Integration test image"
    }
  );
}

async function cleanup() {
  if (!connected) return;

  const failures = [];

  // Discover all sessions belonging to
  // these exact temporary product IDs.
  const records = await Upload.find({
    productId: { $in: productIds }
  }).lean();

  for (const record of records) {
    const product = String(record.productId);
    const image = String(record.imageId);

    assert.equal(
      record.pendingKey,
      `uploads/pending/${product}/${image}`
    );

    assert.equal(
      record.finalKey,
      `products/${product}/${image}.webp`
    );

    testKeys.add(record.pendingKey);
    testKeys.add(record.finalKey);
  }

  for (const key of testKeys) {
    try {
      await storage.deleteStorageObject(key);
    } catch (error) {
      failures.push(key);

      console.error(
        "Storage cleanup failed:",
        key,
        error.name
      );
    }
  }

  if (failures.length === 0) {
    await withCatalogTransaction(async session => {
      await Cleanup.deleteMany(
        { productId: { $in: productIds } },
        { session }
      );

      await Upload.deleteMany(
        { productId: { $in: productIds } },
        { session }
      );

      await Product.deleteMany(
        { _id: { $in: productIds } },
        { session }
      );

      await Category.deleteOne(
        { _id: categoryId },
        { session }
      );
    });
  }

  await AdminSession.deleteMany({
    adminId: { $in: adminIds }
  });

  await Admin.deleteMany({
    _id: { $in: adminIds }
  });

  assert.equal(
    failures.length,
    0,
    "Storage cleanup incomplete; test records retained"
  );

  assert.equal(
    await Product.countDocuments({
      _id: { $in: productIds }
    }),
    0
  );

  assert.equal(
    await Upload.countDocuments({
      productId: { $in: productIds }
    }),
    0
  );

  console.log("Targeted test fixture cleanup: PASS");
}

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

  sts = new STSClient({
    region: config.region,
    credentials: fromIni({
      profile: config.profile
    })
  });

  const identity = await sts.send(
    new GetCallerIdentityCommand({})
  );

  assert.equal(
    identity.Arn,
    "arn:aws:iam::631292869783:user/beauty-ecommerce/BeautyEcommerceLocalDevelopment"
  );

  pass("Development AWS identity verified");

  const connection = await connectDatabase();

  connected = true;

  assert.equal(
    connection.name,
    "beauty_ecommerce_dev"
  );

  pass("Development database verified");

  console.log("Test fixture prefix:", prefix);

  await withCatalogTransaction(async session => {
    await new Category({
      _id: categoryId,
      name: prefix,
      slug: prefix,
      isActive: true
    }).save({ session });

    for (const [index, id] of productIds.entries()) {
      await new Product({
        _id: id,
        name: `${prefix}-${index}`,
        slug: `${prefix}-${index}`,
        sku: `IMG-${suffix}-${index}`,
        categoryId,
        mrp: 100000,
        sellingPrice: 80000,
        status: "draft"
      }).save({ session });
    }
  });

  const image = await sharp({
    create: {
      width: 300,
      height: 200,
      channels: 3,
      background: "#ffffff"
    }
  }).png().toBuffer();


  const cookies = await createAdmin(0);

  pass("Temporary admin authenticated");

  async function attach(id) {
    const reservation = await reserve(
      id,
      cookies,
      image
    );

    expectStatus(reservation, 201);

    await sendToS3(
      reservation.body.data,
      image
    );

    const result = await confirm(
      id,
      cookies,
      reservation.body.data.uploadId
    );

    expectStatus(result, 200);

    return result.body.data.image;
  }

  function update(id, imageId, input) {
    return api(
      "patch",
      imagePath(id, `/${imageId}`),
      cookies,
      input
    );
  }

  function reorder(id, imageIds) {
    return api(
      "patch",
      imagePath(id, "/reorder"),
      cookies,
      { imageIds }
    );
  }

  function remove(id, imageId) {
    return api(
      "delete",
      imagePath(id, `/${imageId}`),
      cookies,
      {}
    );
  }

  async function readProduct(id) {
    return Product.findById(id).lean();
  }

  async function assertImageMissing(key) {
    const url =
      await storage.createPreviewUrl(key);

    const response = await fetch(url, {
      signal: AbortSignal.timeout(15000)
    });

    const body = await response.text();

    assert.equal(response.status, 404);
    assert.match(body, /NoSuchKey/);
  }

  const first = await attach(productId);
  const second = await attach(productId);
  const third = await attach(productId);

  const firstId = String(first._id);
  const secondId = String(second._id);
  const thirdId = String(third._id);

  pass("Three verified S3 images attached");

  expectStatus(
    await api(
      "patch",
      imagePath(productId, `/${firstId}`),
      null,
      { altText: "Unauthorized" }
    ),
    401
  );

  pass("Unauthenticated image editing rejected");

  expectStatus(
    await update(
      productId,
      firstId,
      { altText: "Front view of serum" }
    ),
    200
  );

  let product = await readProduct(productId);

  assert.equal(
    product.images[0].altText,
    "Front view of serum"
  );

  pass("Image alt text updated");

  expectStatus(
    await update(
      productId,
      firstId,
      { key: "products/unauthorized.webp" }
    ),
    400
  );

  pass("Client-controlled storage key rejected");

  expectStatus(
    await update(
      productId,
      firstId,
      { isPrimary: false }
    ),
    400
  );

  pass("Direct primary flag removal rejected");

  expectStatus(
    await update(
      productId,
      secondId,
      { isPrimary: true }
    ),
    200
  );

  product = await readProduct(productId);

  assert.equal(
    product.images.filter(
      item => item.isPrimary
    ).length,
    1
  );

  assert.equal(
    String(
      product.images.find(
        item => item.isPrimary
      )._id
    ),
    secondId
  );

  pass("Primary image changed successfully");

  expectStatus(
    await update(
      otherProductId,
      firstId,
      { altText: "Cross-product attempt" }
    ),
    404,
    "PRODUCT_IMAGE_NOT_FOUND"
  );

  pass("Cross-product image modification rejected");

  expectStatus(
    await reorder(
      productId,
      [thirdId, firstId, secondId]
    ),
    200
  );

  product = await readProduct(productId);

  assert.deepEqual(
    product.images.map(item => String(item._id)),
    [thirdId, firstId, secondId]
  );

  assert.deepEqual(
    product.images.map(item => item.displayOrder),
    [0, 1, 2]
  );

  assert.equal(product.images[2].isPrimary, true);

  pass("Image reorder preserves primary selection");

  expectStatus(
    await reorder(
      productId,
      [firstId, secondId]
    ),
    409,
    "PRODUCT_IMAGE_ORDER_CONFLICT"
  );

  pass("Incomplete reorder rejected");

  expectStatus(
    await reorder(
      productId,
      [firstId, firstId, secondId]
    ),
    400
  );

  pass("Duplicate reorder IDs rejected");

  expectStatus(
    await reorder(
      productId,
      [
        firstId,
        secondId,
        String(new mongoose.Types.ObjectId())
      ]
    ),
    409,
    "PRODUCT_IMAGE_ORDER_CONFLICT"
  );

  pass("Unknown reorder image rejected");

  expectStatus(
    await remove(otherProductId, firstId),
    404,
    "PRODUCT_IMAGE_NOT_FOUND"
  );

  pass("Cross-product deletion rejected");

  // Test a cleanup job that must not delete
  // a currently referenced image.
  const blockedJob = await Cleanup.create({
    productId,
    imageId: firstId,
    key: first.key
  });

  const blocked = await recovery.processCleanupJob(
    blockedJob._id
  );

  assert.equal(blocked.status, "blocked");

  const blockedRecord =
    await Cleanup.findById(blockedJob._id);

  assert.equal(
    blockedRecord.lastError,
    "IMAGE_STILL_REFERENCED"
  );

  const protectedPreview = await fetch(
    await storage.createPreviewUrl(first.key),
    { signal: AbortSignal.timeout(15000) }
  );

  assert.equal(protectedPreview.status, 200);

  await protectedPreview.body?.cancel();

  pass("Recovery preserves referenced S3 image");

  // Remove only the synthetic blocked test job.
  await Cleanup.deleteOne({
    _id: blockedJob._id,
    productId,
    key: first.key
  });

  const deleted = await remove(
    productId,
    secondId
  );

  expectStatus(deleted, 200);

  assert.equal(
    deleted.body.data.cleanupPending,
    true
  );

  product = await readProduct(productId);

  assert.equal(product.images.length, 2);

  assert.equal(
    product.images[0].isPrimary,
    true
  );

  assert.equal(
    String(product.images[0]._id),
    thirdId
  );

  assert.deepEqual(
    product.images.map(item => item.displayOrder),
    [0, 1]
  );

  pass("Primary deletion assigns next image automatically");

  const job = await Cleanup.findOne({
    productId,
    imageId: secondId
  });

  assert.ok(job);
  assert.equal(job.status, "pending");
  assert.equal(job.key, second.key);

  pass("Durable S3 deletion job created");

  const beforeCleanup = await fetch(
    await storage.createPreviewUrl(second.key),
    { signal: AbortSignal.timeout(15000) }
  );

  assert.equal(beforeCleanup.status, 200);

  await beforeCleanup.body?.cancel();

  pass("S3 object retained until worker executes");

  const outcomes = await Promise.all([
    recovery.processCleanupJob(job._id),
    recovery.processCleanupJob(job._id)
  ]);

  assert.equal(
    outcomes.filter(
      item => item.status === "completed"
    ).length,
    1
  );

  assert.equal(
    outcomes.filter(
      item => item.status === "skipped"
    ).length,
    1
  );

  pass("Concurrent cleanup claims prevent duplicate processing");

  const finished = await Cleanup.findById(job._id);

  assert.equal(finished.status, "completed");
  assert.ok(finished.completedAt);
  assert.ok(finished.purgeAt);

  await assertImageMissing(second.key);

  pass("Deleted image removed from current S3 storage");

  const repeated =
    await recovery.processCleanupJob(job._id);

  assert.equal(repeated.status, "skipped");

  pass("Completed cleanup is idempotent");

  // Test deletion of a secondary image.
  expectStatus(
    await remove(productId, firstId),
    200
  );

  product = await readProduct(productId);

  assert.equal(product.images.length, 1);
  assert.equal(product.images[0].isPrimary, true);
  assert.equal(
    String(product.images[0]._id),
    thirdId
  );

  pass("Secondary deletion preserves primary image");

  const secondaryJob = await Cleanup.findOne({
    productId,
    imageId: firstId
  });

  assert.equal(
    (
      await recovery.processCleanupJob(
        secondaryJob._id
      )
    ).status,
    "completed"
  );

  await assertImageMissing(first.key);

  pass("Secondary image S3 cleanup successful");

  expectStatus(
    await remove(productId, thirdId),
    200
  );

  product = await readProduct(productId);

  assert.equal(product.images.length, 0);

  pass("Draft product supports zero images");

  const lastJob = await Cleanup.findOne({
    productId,
    imageId: thirdId
  });

  assert.equal(
    (
      await recovery.processCleanupJob(
        lastJob._id
      )
    ).status,
    "completed"
  );

  await assertImageMissing(third.key);

  pass("Last image S3 cleanup successful");

  // Expired pending upload recovery.
  const expired = await reserve(
    expiredProductId,
    cookies,
    image
  );

  expectStatus(expired, 201);

  await sendToS3(expired.body.data, image);

  const expiredId =
    expired.body.data.uploadId;

  const expiryUpdate = await Upload.collection.updateOne(
    {
      _id: new mongoose.Types.ObjectId(expiredId),
      productId: expiredProductId
    },
    {
      $set: {
        expiresAt: new Date(
          Date.now() -
          recovery.RECOVERY_GRACE_MS -
          60000
        )
      }
    }
  );

  assert.equal(expiryUpdate.matchedCount, 1);
  assert.equal(expiryUpdate.modifiedCount, 1);

  const expiryFixture = await Upload.findById(expiredId);

  assert.ok(
    expiryFixture.expiresAt.getTime() <
    Date.now() - recovery.RECOVERY_GRACE_MS
  );

  console.log("Expired test fixture verified: PASS");

  const recovered =
    await recovery.recoverUpload(expiredId);

  assert.equal(recovered.status, "completed");

  const expiredRecord =
    await Upload.findById(expiredId);

  assert.equal(expiredRecord.status, "failed");

  assert.equal(
    expiredRecord.failureCode,
    "UPLOAD_EXPIRED"
  );

  assert.equal(
    expiredRecord.cleanupRequired,
    false
  );

  assert.ok(expiredRecord.purgeAt);

  pass("Expired upload safely recovered");

  const { HeadObjectCommand } =
    require("@aws-sdk/client-s3");

  await assert.rejects(
    getS3Client().send(
      new HeadObjectCommand({
        Bucket: config.bucket,
        Key: expiredRecord.pendingKey,
        ExpectedBucketOwner: config.accountId
      })
    ),
    error =>
      error.$metadata?.httpStatusCode === 404
  );

  pass("Expired temporary S3 object removed");

  // Unexpired upload must not be recovered.
  const active = await reserve(
    otherProductId,
    cookies,
    image
  );

  expectStatus(active, 201);

  assert.equal(
    (
      await recovery.recoverUpload(
        active.body.data.uploadId
      )
    ).status,
    "skipped"
  );

  pass("Active upload remains protected");

  // Simulate an interrupted processing session.
  const processingUpdate = await Upload.collection.updateOne(
    {
      _id: new mongoose.Types.ObjectId(
        active.body.data.uploadId
      ),
      productId: otherProductId
    },
    {
      $set: {
        status: "processing",
        cleanupRequired: true,
        processingStartedAt: new Date(
          Date.now() - 3600000
        ),
        expiresAt: new Date(
          Date.now() - 3600000
        )
      }
    }
  );

  assert.equal(
    (
      await recovery.recoverUpload(
        active.body.data.uploadId
      )
    ).status,
    "skipped"
  );

  assert.equal(processingUpdate.matchedCount, 1);
  assert.equal(processingUpdate.modifiedCount, 1);

  const processing = await Upload.findById(
    active.body.data.uploadId
  );

  assert.equal(processing.status, "processing");

  assert.equal(
    processing.cleanupRequired,
    true
  );

  pass("Interrupted processing record preserved");

  // Verify archived product protection.
  const archivedImage =
    await attach(archiveProductId);

  expectStatus(
    await api(
      "post",
      `${base}/products/${archiveProductId}/archive`,
      cookies,
      {}
    ),
    200
  );

  expectStatus(
    await update(
      archiveProductId,
      archivedImage._id,
      { altText: "Not permitted" }
    ),
    409,
    "PRODUCT_DRAFT_REQUIRED"
  );

  expectStatus(
    await remove(
      archiveProductId,
      archivedImage._id
    ),
    409,
    "PRODUCT_DRAFT_REQUIRED"
  );

  pass("Archived image editing and deletion rejected");

  const dryRun = await recovery.runRecovery({
    limit: 20,
    dryRun: true
  });

  assert.equal(dryRun.dryRun, true);
  assert.equal(dryRun.completed, 0);
  assert.ok(dryRun.processingNeedsReview >= 1);

  pass("Dry run identifies interrupted processing");

  // Explicitly incomplete draft fixture.
  expectStatus(
    await api(
      "patch",
      `${base}/products/${productId}`,
      cookies,
      { description: "" }
    ),
    200
  );

  expectStatus(
    await api(
      "post",
      `${base}/products/${productId}/publish`,
      cookies,
      {}
    ),
    409,
    "PRODUCT_DESCRIPTION_REQUIRED"
  );

  pass("Incomplete draft publishing rejected");
}

async function main() {
  try {
    await run();
  } finally {
    try {
      await cleanup();

      if (connected) {
        assert.equal(
          await Cleanup.countDocuments({
            productId: { $in: productIds }
          }),
          0
        );

        console.log(
          "Cleanup queue fixture removal: PASS"
        );
      }
    } finally {
      sts?.destroy();

      if (connected) {
        getS3Client().destroy();
      }

      await disconnectDatabase();
    }
  }

  console.log(
    `\nImage Management API Tests: ${passed} PASS`
  );
}

main().catch(error => {
  console.error(
    "Image Management Test Failed:",
    error.name,
    error.message
  );

  process.exitCode = 1;
});
