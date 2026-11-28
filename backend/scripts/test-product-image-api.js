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

  const uploadInput = {
    contentType: "image/png",
    size: image.length
  };

  expectStatus(
    await api(
      "post",
      imagePath(productId, "/upload-request"),
      null,
      uploadInput
    ),
    401
  );

  pass("Unauthenticated upload request rejected");

  expectStatus(
    await api(
      "get",
      imagePath(productId),
      null
    ),
    401
  );

  pass("Unauthenticated image listing rejected");

  const cookies = await createAdmin(0);
  const otherCookies = await createAdmin(1);

  pass("Temporary admins authenticated");

  const missingOrigin = await request(app)
    .post(imagePath(productId, "/upload-request"))
    .set("Cookie", cookies)
    .send(uploadInput);

  expectStatus(missingOrigin, 403);

  pass("Missing mutation origin rejected");

  const wrongOrigin = await request(app)
    .post(imagePath(productId, "/upload-request"))
    .set("Cookie", cookies)
    .set("Origin", "http://localhost:5173")
    .send(uploadInput);

  expectStatus(wrongOrigin, 403);

  pass("Storefront origin rejected");

  expectStatus(
    await api(
      "post",
      imagePath(productId, "/upload-request"),
      cookies,
      {
        ...uploadInput,
        finalKey: "products/unauthorized.webp"
      }
    ),
    400,
    "INVALID_IMAGE_REQUEST"
  );

  pass("Client-controlled storage key rejected");

  expectStatus(
    await reserve(
      new mongoose.Types.ObjectId(),
      cookies,
      image
    ),
    404,
    "PRODUCT_NOT_FOUND"
  );

  pass("Missing product rejected");

  const reservation = await reserve(
    productId,
    cookies,
    image
  );

  expectStatus(reservation, 201);

  const permission = reservation.body.data;

  assert.ok(permission.uploadId);
  assert.ok(permission.fields);
  assert.ok(permission.url);

  pass("Authenticated upload permission issued");

  const record = await Upload.findById(
    permission.uploadId
  );

  assert.equal(record.status, "pending");

  assert.equal(
    String(record.adminId),
    String(adminIds[0])
  );

  assert.equal(
    String(record.productId),
    String(productId)
  );

  pass("Upload session bound to admin and product");

  expectStatus(
    await confirm(
      productId,
      otherCookies,
      permission.uploadId
    ),
    404,
    "IMAGE_UPLOAD_NOT_FOUND"
  );

  pass("Another admin cannot confirm upload");

  expectStatus(
    await confirm(
      otherProductId,
      cookies,
      permission.uploadId
    ),
    404,
    "IMAGE_UPLOAD_NOT_FOUND"
  );

  pass("Cross-product confirmation rejected");

  expectStatus(
    await api(
      "delete",
      `${base}/products/${productId}`,
      cookies,
      {}
    ),
    409,
    "PRODUCT_HAS_ACTIVE_UPLOADS"
  );

  pass("Product deletion blocked during upload");

  await sendToS3(permission, image);

  pass("Actual direct S3 upload successful");

  const confirmations = await Promise.all([
    confirm(
      productId,
      cookies,
      permission.uploadId
    ),

    confirm(
      productId,
      cookies,
      permission.uploadId
    )
  ]);

  assert.ok(
    confirmations.some(item => item.status === 200)
  );

  for (const response of confirmations) {
    assert.ok(
      [200, 409].includes(response.status),
      `Unexpected confirmation status: ${response.status}`
    );
  }

  const product = await Product.findById(productId);

  assert.equal(product.images.length, 1);

  pass("Concurrent confirmation attaches one image only");

  assert.equal(product.images[0].isPrimary, true);

  assert.equal(
    product.images[0].altText,
    "Integration test image"
  );

  assert.equal(
    product.images[0].key,
    record.finalKey
  );

  pass("First image becomes primary");

  const completed = await Upload.findById(
    permission.uploadId
  );

  assert.equal(completed.status, "completed");

  assert.ok(completed.completedAt);

  assert.equal(completed.cleanupRequired, false);

  pass("Upload session completed and cleanup recorded");

  const repeated = await confirm(
    productId,
    cookies,
    permission.uploadId
  );

  expectStatus(repeated, 200);

  assert.equal(
    repeated.body.data.alreadyCompleted,
    true
  );

  pass("Repeated confirmation is idempotent");

  const listing = await api(
    "get",
    imagePath(productId),
    cookies
  );

  expectStatus(listing, 200);

  assert.equal(listing.body.data.images.length, 1);

  assert.equal(
    listing.headers["cache-control"],
    "no-store"
  );

  pass("Protected image listing works");

  const preview =
    listing.body.data.images[0].previewUrl;

  const previewResponse = await fetch(preview, {
    signal: AbortSignal.timeout(15000)
  });

  assert.equal(previewResponse.status, 200);

  const metadata = await sharp(
    Buffer.from(
      await previewResponse.arrayBuffer()
    )
  ).metadata();

  assert.equal(metadata.format, "webp");
  assert.equal(metadata.width, 300);
  assert.equal(metadata.height, 200);

  pass("Private preview contains verified WebP image");

  const second = await reserve(
    productId,
    cookies,
    image
  );

  expectStatus(second, 201);

  await sendToS3(second.body.data, image);

  expectStatus(
    await confirm(
      productId,
      cookies,
      second.body.data.uploadId
    ),
    200
  );

  const twoImages =
    await Product.findById(productId);

  assert.equal(twoImages.images.length, 2);

  assert.equal(
    twoImages.images.filter(item => item.isPrimary).length,
    1
  );

  assert.equal(
    twoImages.images[1].isPrimary,
    false
  );

  pass("Second image preserves existing primary image");

  const fakeImage =
    Buffer.from("This is not an image");

  const fake = await reserve(
    otherProductId,
    cookies,
    fakeImage
  );

  expectStatus(fake, 201);

  await sendToS3(fake.body.data, fakeImage);

  expectStatus(
    await confirm(
      otherProductId,
      cookies,
      fake.body.data.uploadId
    ),
    400,
    "INVALID_PRODUCT_IMAGE"
  );

  const fakeRecord = await Upload.findById(
    fake.body.data.uploadId
  );

  assert.equal(fakeRecord.status, "failed");

  assert.equal(fakeRecord.cleanupRequired, true);

  assert.equal(
    (await Product.findById(otherProductId))
      .images.length,
    0
  );

  pass("Fake image rejected and recovery record retained");

  const expired = await reserve(
    expiredProductId,
    cookies,
    image
  );

  expectStatus(expired, 201);

  // Modify only this test fixture to
  // simulate an expired upload session.
  await Upload.collection.updateOne(
    {
      _id: new mongoose.Types.ObjectId(
        expired.body.data.uploadId
      ),
      productId: expiredProductId
    },
    {
      $set: {
        expiresAt: new Date(Date.now() - 1000)
      }
    }
  );

  expectStatus(
    await confirm(
      expiredProductId,
      cookies,
      expired.body.data.uploadId
    ),
    410,
    "IMAGE_UPLOAD_EXPIRED"
  );

  pass("Expired upload confirmation rejected");

  const archived = await api(
    "post",
    `${base}/products/${archiveProductId}/archive`,
    cookies,
    {}
  );

  expectStatus(archived, 200);

  expectStatus(
    await reserve(
      archiveProductId,
      cookies,
      image
    ),
    409,
    "PRODUCT_DRAFT_REQUIRED"
  );

  pass("Archived product upload rejected");

  const reservations = await Promise.all(
    Array.from(
      { length: 12 },
      () => reserve(
        limitProductId,
        cookies,
        image
      )
    )
  );

  assert.equal(
    reservations.filter(item => item.status === 201).length,
    10
  );

  assert.equal(
    reservations.filter(item => item.status === 409).length,
    2
  );

  for (const response of reservations) {
    if (response.status === 409) {
      assert.equal(
        response.body.code,
        "PRODUCT_IMAGE_LIMIT"
      );
    }
  }

  pass("Concurrent reservations enforce 10-image limit");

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

  expectStatus(
    await api(
      "post",
      `${base}/auth/logout`,
      cookies,
      {}
    ),
    200
  );

  expectStatus(
    await api(
      "get",
      imagePath(productId),
      cookies
    ),
    401
  );

  pass("Revoked admin session cannot access images");
}

async function main() {
  try {
    await run();
  } finally {
    try {
      await cleanup();
    } finally {
      sts?.destroy();

      if (connected) {
        getS3Client().destroy();
      }

      await disconnectDatabase();
    }
  }

  console.log(
    `\nProduct Image API Tests: ${passed} PASS`
  );
}

main().catch(error => {
  console.error(
    "Image API Test Failed:",
    error.name,
    error.message
  );

  process.exitCode = 1;
});
