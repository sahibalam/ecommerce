const test = require("node:test");
const assert = require("node:assert/strict");
const mongoose = require("mongoose");

const Upload =
  require("../../src/models/ProductImageUpload");

function fixture(overrides = {}) {
  const productId =
    new mongoose.Types.ObjectId();

  const imageId =
    new mongoose.Types.ObjectId();

  return new Upload({
    productId,
    imageId,
    adminId: new mongoose.Types.ObjectId(),

    pendingKey:
      `uploads/pending/${productId}/${imageId}`,

    finalKey:
      `products/${productId}/${imageId}.webp`,

    contentType: "image/png",
    declaredSize: 1024,

    expiresAt: new Date(
      Date.now() + 900000
    ),

    ...overrides
  });
}

const versionFields = [
  "reservedProductVersion",
  "processingProductVersion",
  "completedProductVersion"
];

test("Legacy upload record remains valid", async () => {
  const upload = fixture();

  await upload.validate();

  for (const field of versionFields) {
    assert.equal(upload[field], null);
  }

  assert.equal(
    upload.concurrentProductChange,
    false
  );
});

for (const field of versionFields) {
  for (const value of [0, 1, 100, null]) {
    test(`${field} accepts ${value}`, async () => {
      const upload = fixture({
        [field]: value
      });

      await upload.validate();

      assert.equal(upload[field], value);
    });
  }

  for (const value of [
    -1,
    1.5,
    Number.MAX_SAFE_INTEGER + 1
  ]) {
    test(`${field} rejects ${value}`, async () => {
      const upload = fixture({
        [field]: value
      });

      await assert.rejects(
        () => upload.validate(),
        error => {
          assert.ok(error.errors[field]);
          return true;
        }
      );
    });
  }
}

test("Normal completed upload retains versions", async () => {
  const upload = fixture({
    status: "completed",
    processingStartedAt: new Date(),
    completedAt: new Date(),

    reservedProductVersion: 5,
    processingProductVersion: 5,
    completedProductVersion: 6,

    concurrentProductChange: false
  });

  await upload.validate();

  const data = upload.toObject();

  assert.equal(data.reservedProductVersion, 5);
  assert.equal(data.processingProductVersion, 5);
  assert.equal(data.completedProductVersion, 6);
  assert.equal(data.concurrentProductChange, false);
});

test("Concurrent completed upload retains conflict flag", async () => {
  const upload = fixture({
    status: "completed",
    processingStartedAt: new Date(),
    completedAt: new Date(),

    reservedProductVersion: 5,
    processingProductVersion: 5,
    completedProductVersion: 7,

    concurrentProductChange: true
  });

  await upload.validate();

  const data = upload.toObject();

  assert.equal(data.processingProductVersion, 5);
  assert.equal(data.completedProductVersion, 7);
  assert.equal(data.concurrentProductChange, true);
});

test("Cleanup safety remains enforced", async () => {
  const upload = fixture({
    cleanupRequired: true,
    purgeAt: new Date()
  });

  await assert.rejects(
    () => upload.validate(),
    error => {
      assert.ok(error.errors.purgeAt);
      return true;
    }
  );
});
