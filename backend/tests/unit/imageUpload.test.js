const test = require("node:test");
const assert = require("node:assert/strict");
const mongoose = require("mongoose");
const sharp = require("sharp");

const {
  parseStorageConfig
} = require("../../src/config/storage");

const ProductImageUpload =
  require("../../src/models/ProductImageUpload");

const {
  processImage
} = require("../../src/services/imageProcessingService");

const config = {
  STORAGE_ENABLED: "true",
  STORAGE_REGION: "ap-south-1",
  STORAGE_BUCKET:
    "beauty-ecommerce-dev-assets-631292869783",
  STORAGE_ACCOUNT_ID: "631292869783",
  STORAGE_AWS_PROFILE: "beauty-ecommerce"
};

function uploadData() {
  const productId = new mongoose.Types.ObjectId();
  const adminId = new mongoose.Types.ObjectId();
  const imageId = new mongoose.Types.ObjectId();

  return {
    productId,
    adminId,
    imageId,
    pendingKey:
      `uploads/pending/${productId}/${imageId}`,
    finalKey:
      `products/${productId}/${imageId}.webp`,
    contentType: "image/png",
    declaredSize: 1000,
    expiresAt: new Date(Date.now() + 900000)
  };
}

async function makeImage(
  format = "png",
  width = 100,
  height = 100
) {
  return sharp({
    create: {
      width,
      height,
      channels: 3,
      background: "#ffffff"
    }
  }).toFormat(format).toBuffer();
}

test("Storage disabled by default", () => {
  assert.equal(
    parseStorageConfig({}, "test").enabled,
    false
  );
});

test("Valid development storage configuration", () => {
  const result =
    parseStorageConfig(config, "development");

  assert.equal(result.enabled, true);
  assert.equal(result.maxImageBytes, 5242880);
});

for (const [field, value] of [
  ["STORAGE_BUCKET", "unrelated-bucket"],
  ["STORAGE_AWS_PROFILE", "newaccount"],
  ["STORAGE_ACCOUNT_ID", "761990338460"],
  ["STORAGE_REGION", "us-east-1"],
  ["STORAGE_MAX_IMAGE_BYTES", "999999999"],
  ["STORAGE_UPLOAD_EXPIRY_SECONDS", "3600"],
  ["STORAGE_SESSION_EXPIRY_SECONDS", "300"]
]) {
  test(`Reject unsafe ${field}`, () => {
    assert.throws(() =>
      parseStorageConfig({
        ...config,
        [field]: value
      }, "development")
    );
  });
}

test("Production rejects local AWS profile", () => {
  assert.throws(() =>
    parseStorageConfig(config, "production")
  );
});

test("Production rejects development bucket", () => {
  assert.throws(() =>
    parseStorageConfig({
      ...config,
      STORAGE_AWS_PROFILE: ""
    }, "production")
  );
});

test("Valid image upload session", async () => {
  const document =
    new ProductImageUpload(uploadData());

  await document.validate();

  assert.equal(document.status, "pending");
});

for (const [field, value] of [
  ["pendingKey", "unauthorized/test.png"],
  ["finalKey", "products/other.webp"],
  ["contentType", "image/svg+xml"],
  ["declaredSize", 0],
  ["declaredSize", 1.5],
  ["declaredSize", 5242881],
  ["status", "unknown"],
  ["productId", null],
  ["adminId", null],
  ["expiresAt", null]
]) {
  test(`Reject invalid session ${field}`, async () => {
    const document = new ProductImageUpload({
      ...uploadData(),
      [field]: value
    });

    await assert.rejects(document.validate());
  });
}

test("Completed session requires timestamp", async () => {
  const document = new ProductImageUpload({
    ...uploadData(),
    status: "completed"
  });

  await assert.rejects(document.validate());
});

test("Processing session requires timestamp", async () => {
  const document = new ProductImageUpload({
    ...uploadData(),
    status: "processing"
  });

  await assert.rejects(document.validate());
});

test("Pending cleanup record cannot expire", async () => {
  const document = new ProductImageUpload({
    ...uploadData(),
    cleanupRequired: true,
    purgeAt: new Date()
  });

  await assert.rejects(document.validate());
});

for (const format of ["png", "jpeg", "webp"]) {
  test(`Convert ${format} to WebP`, async () => {
    const input = await makeImage(format);

    const result = await processImage(
      input,
      `image/${format}`
    );

    const metadata =
      await sharp(result.buffer).metadata();

    assert.equal(metadata.format, "webp");
    assert.equal(result.contentType, "image/webp");
    assert.equal(result.width, 100);
    assert.equal(result.height, 100);
  });
}

test("Large image resized without distortion", async () => {
  const input = await makeImage("png", 3000, 1500);

  const result =
    await processImage(input, "image/png");

  assert.equal(result.width, 2000);
  assert.equal(result.height, 1000);
});

test("Small image is not enlarged", async () => {
  const input = await makeImage("png", 80, 40);

  const result =
    await processImage(input, "image/png");

  assert.equal(result.width, 80);
  assert.equal(result.height, 40);
});

test("Reject fake image bytes", async () => {
  await assert.rejects(
    processImage(
      Buffer.from("not an image"),
      "image/png"
    )
  );
});

test("Reject MIME mismatch", async () => {
  const input = await makeImage("png");

  await assert.rejects(
    processImage(input, "image/jpeg")
  );
});

test("Reject unsupported image type", async () => {
  const input = await makeImage("png");

  await assert.rejects(
    processImage(input, "image/svg+xml")
  );
});

test("Reject oversized file", async () => {
  await assert.rejects(
    processImage(
      Buffer.alloc(5242881),
      "image/png"
    )
  );
});

test("Reject empty image", async () => {
  await assert.rejects(
    processImage(
      Buffer.alloc(0),
      "image/png"
    )
  );
});

test("Reject oversized pixel dimensions", async () => {
  const input = await makeImage("png", 6000, 5000);

  await assert.rejects(
    processImage(input, "image/png")
  );
});

test("Remove EXIF metadata", async () => {
  const input = await sharp({
    create: {
      width: 100,
      height: 100,
      channels: 3,
      background: "#ffffff"
    }
  }).withMetadata().jpeg().toBuffer();

  const original =
    await sharp(input).metadata();

  assert.ok(original.exif);

  const result =
    await processImage(input, "image/jpeg");

  const metadata =
    await sharp(result.buffer).metadata();

  assert.equal(metadata.exif, undefined);
});

test("Reject animated GIF input", async () => {
  await assert.rejects(
    processImage(
      Buffer.from("GIF89a"),
      "image/gif"
    )
  );
});
