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
const parentCategoryId = new mongoose.Types.ObjectId();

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

      await Category.deleteMany(
        { _id: { $in: [categoryId, parentCategoryId] } },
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

  function action(id, name) {
    return api(
      "post",
      `${base}/products/${id}/${name}`,
      cookies,
      {}
    );
  }

  function patch(id, input) {
    return api(
      "patch",
      `${base}/products/${id}`,
      cookies,
      input
    );
  }

  async function readProduct(id) {
    return Product.findById(id).lean();
  }

  async function attach(id) {
    const permission = await reserve(
      id,
      cookies,
      image
    );

    expectStatus(permission, 201);

    await sendToS3(
      permission.body.data,
      image
    );

    const confirmed = await confirm(
      id,
      cookies,
      permission.body.data.uploadId
    );

    expectStatus(confirmed, 200);

    return confirmed.body.data.image;
  }

  const completeDetails = {
    description: "Integration test hydrating serum",
    netQuantity: "30 ml",
    gstRate: 18
  };

  expectStatus(
    await api(
      "post",
      `${base}/products/${productId}/publish`,
      null,
      {}
    ),
    401
  );

  pass("Unauthorized publishing rejected");

  expectStatus(
    await action(productId, "publish"),
    409,
    "PRODUCT_DESCRIPTION_REQUIRED"
  );

  pass("Missing description rejected");

  expectStatus(
    await patch(productId, {
      description: completeDetails.description
    }),
    200
  );

  expectStatus(
    await action(productId, "publish"),
    409,
    "PRODUCT_NET_QUANTITY_REQUIRED"
  );

  pass("Missing net quantity rejected");

  expectStatus(
    await patch(productId, {
      netQuantity: completeDetails.netQuantity
    }),
    200
  );

  expectStatus(
    await action(productId, "publish"),
    409,
    "PRODUCT_GST_REQUIRED"
  );

  pass("Unconfigured GST rejected");

  expectStatus(
    await patch(productId, { gstRate: 18 }),
    200
  );

  expectStatus(
    await action(productId, "publish"),
    409,
    "PRODUCT_IMAGES_REQUIRED"
  );

  pass("Publishing without images rejected");

  const attached = await attach(productId);

  const verified = await storage.verifyPermanentImage(
    attached.key
  );

  assert.equal(verified.contentType, "image/webp");
  assert.ok(verified.size > 0);

  pass("Actual permanent S3 image verified");

  // All category changes are limited to test fixtures.
  async function updateCategory(id, input) {
    await withCatalogTransaction(async session => {
      const result = await Category.updateOne(
        { _id: id },
        { $set: input },
        { session }
      );

      assert.equal(result.matchedCount, 1);
    });
  }

  await updateCategory(categoryId, {
    isActive: false
  });

  expectStatus(
    await action(productId, "publish"),
    409,
    "PRODUCT_CATEGORY_INACTIVE"
  );

  pass("Inactive category blocks publishing");

  await updateCategory(categoryId, {
    isActive: true
  });

  await withCatalogTransaction(async session => {
    await new Category({
      _id: parentCategoryId,
      name: `${prefix}-parent`,
      slug: `${prefix}-parent`,
      isActive: false
    }).save({ session });

    await Category.updateOne(
      { _id: categoryId },
      { $set: { parentId: parentCategoryId } },
      { session }
    );
  });

  expectStatus(
    await action(productId, "publish"),
    409,
    "PRODUCT_PARENT_CATEGORY_INACTIVE"
  );

  pass("Inactive parent category blocks publishing");

  await updateCategory(parentCategoryId, {
    isActive: true
  });

  // Create an unfinished upload.
  const active = await reserve(
    productId,
    cookies,
    image
  );

  expectStatus(active, 201);

  expectStatus(
    await action(productId, "publish"),
    409,
    "PRODUCT_HAS_ACTIVE_UPLOADS"
  );

  pass("Active image upload blocks publishing");

  // Finish the reservation normally.
  await sendToS3(active.body.data, image);

  expectStatus(
    await confirm(
      productId,
      cookies,
      active.body.data.uploadId
    ),
    200
  );

  pass("Active upload successfully finalized");

  // Verify concurrent product changes are detected.
  const originalVerify = storage.verifyPermanentImage;

  let enterVerification;
  let releaseVerification;

  const entered = new Promise(resolve => {
    enterVerification = resolve;
  });

  const released = new Promise(resolve => {
    releaseVerification = resolve;
  });

  let intercepted = false;

  storage.verifyPermanentImage = async key => {
    const result = await originalVerify(key);

    if (!intercepted) {
      intercepted = true;
      enterVerification();
    }

    await released;

    return result;
  };

  const pendingPublish = action(
    productId,
    "publish"
  ).then(response => response);

  let timer;

  try {
    await Promise.race([
      entered,
      pendingPublish.then(response => {
        throw new Error(
          `Publishing ended before verification: ${response.status}`
        );
      }),
      new Promise((_, reject) => {
        timer = setTimeout(
          () => reject(
            new Error("Verification barrier timed out")
          ),
          30000
        );
      })
    ]);

    expectStatus(
      await patch(productId, {
        description: "Updated during S3 verification"
      }),
      200
    );

  } finally {
    clearTimeout(timer);
    releaseVerification();

    try {
      await pendingPublish;
    } finally {
      storage.verifyPermanentImage = originalVerify;
    }
  }

  expectStatus(
    await pendingPublish,
    409,
    "PRODUCT_PUBLISH_CONFLICT"
  );

  assert.equal(
    (await readProduct(productId)).status,
    "draft"
  );

  pass("Concurrent product modification prevents publishing");

  // Simulate unavailable storage verification.
  const CatalogError = require(
    "../src/utils/catalogError"
  );

  storage.verifyPermanentImage = async () => {
    throw new CatalogError(
      503,
      "PRODUCT_IMAGE_VERIFICATION_UNAVAILABLE",
      "Simulated storage verification failure"
    );
  };

  try {
    expectStatus(
      await action(productId, "publish"),
      503,
      "PRODUCT_IMAGE_VERIFICATION_UNAVAILABLE"
    );

    assert.equal(
      (await readProduct(productId)).status,
      "draft"
    );

    pass("Storage verification failure leaves product unpublished");

  } finally {
    storage.verifyPermanentImage = originalVerify;
  }

  // Actual concurrent publishing.
  const concurrent = await Promise.all([
    action(productId, "publish"),
    action(productId, "publish")
  ]);

  assert.equal(
    concurrent.filter(item => item.status === 200).length,
    1
  );

  assert.equal(
    concurrent.filter(item => item.status === 409).length,
    1
  );

  pass("Concurrent publishing allows exactly one successful transition");

  let product = await readProduct(productId);

  assert.equal(product.status, "published");
  assert.ok(product.publishedAt);

  const firstPublishedAt =
    product.publishedAt.getTime();

  pass("Published status and timestamp persisted");

  expectStatus(
    await patch(productId, {
      description: "Forbidden published edit"
    }),
    409,
    "PRODUCT_UNPUBLISH_REQUIRED"
  );

  pass("Published product editing blocked");

  expectStatus(
    await reserve(productId, cookies, image),
    409,
    "PRODUCT_DRAFT_REQUIRED"
  );

  pass("Published product image upload blocked");

  expectStatus(
    await api(
      "patch",
      imagePath(productId, `/${attached._id}`),
      cookies,
      { altText: "Forbidden published image edit" }
    ),
    409,
    "PRODUCT_DRAFT_REQUIRED"
  );

  pass("Published product image editing blocked");

  expectStatus(
    await action(productId, "publish"),
    409,
    "INVALID_PRODUCT_TRANSITION"
  );

  pass("Duplicate publishing rejected");

  expectStatus(
    await action(productId, "unpublish"),
    200
  );

  product = await readProduct(productId);

  assert.equal(product.status, "draft");

  assert.equal(
    product.publishedAt.getTime(),
    firstPublishedAt
  );

  pass("Unpublish preserves publication history");

  expectStatus(
    await patch(productId, {
      stockQuantity: 0,
      gstRate: 0
    }),
    200
  );

  expectStatus(
    await action(productId, "publish"),
    200
  );

  product = await readProduct(productId);

  assert.equal(product.status, "published");
  assert.equal(product.stockQuantity, 0);
  assert.equal(product.gstRate, 0);

  assert.equal(
    product.publishedAt.getTime(),
    firstPublishedAt
  );

  pass("Zero-stock product with explicit zero GST can be republished");

  pass("Republishing preserves first publication timestamp");

  // Missing S3 object test on a separate temporary product.
  expectStatus(
    await patch(otherProductId, completeDetails),
    200
  );

  const missing = await attach(otherProductId);

  assert.ok(testKeys.has(missing.key));

  await storage.deleteStorageObject(missing.key);

  expectStatus(
    await action(otherProductId, "publish"),
    409,
    "PRODUCT_IMAGE_MISSING"
  );

  assert.equal(
    (await readProduct(otherProductId)).status,
    "draft"
  );

  pass("Missing permanent S3 image blocks publishing");

  // Invalid storage metadata on a temporary product.
  expectStatus(
    await patch(limitProductId, completeDetails),
    200
  );

  const invalidImage = await attach(limitProductId);

  assert.ok(testKeys.has(invalidImage.key));

  const {
    PutObjectCommand
  } = require("@aws-sdk/client-s3");

  await getS3Client().send(
    new PutObjectCommand({
      Bucket: config.bucket,
      Key: invalidImage.key,
      Body: image,
      ContentType: "image/png",
      ServerSideEncryption: "AES256",
      ExpectedBucketOwner: config.accountId
    }),
    {
      abortSignal: AbortSignal.timeout(15000)
    }
  );

  expectStatus(
    await action(limitProductId, "publish"),
    409,
    "PRODUCT_IMAGE_INVALID"
  );

  pass("Invalid permanent image metadata blocks publishing");

  // Archive an already published product.
  expectStatus(
    await action(productId, "archive"),
    200
  );

  product = await readProduct(productId);

  assert.equal(product.status, "archived");

  assert.equal(
    product.publishedAt.getTime(),
    firstPublishedAt
  );

  pass("Published product archived successfully");

  expectStatus(
    await action(productId, "publish"),
    409,
    "INVALID_PRODUCT_TRANSITION"
  );

  pass("Archived product publishing rejected");

  expectStatus(
    await action(productId, "unpublish"),
    409,
    "INVALID_PRODUCT_TRANSITION"
  );

  pass("Archived product unpublishing rejected");
}

async function main() {
  try {
    await run();
  } finally {
    try {
      await cleanup();

      if (connected) {
        assert.equal(
          await Category.countDocuments({
            _id: {
              $in: [categoryId, parentCategoryId]
            }
          }),
          0
        );

        console.log(
          "Category fixture cleanup: PASS"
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
    `\nProduct Publishing API Tests: ${passed} PASS`
  );
}

main().catch(error => {
  console.error(
    "Product Publishing Test Failed:",
    error.name,
    error.message
  );

  process.exitCode = 1;
});
