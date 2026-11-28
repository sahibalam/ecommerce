const assert = require("node:assert/strict");
const mongoose = require("mongoose");
const sharp = require("sharp");

const env = require("../src/config/env");

const {
  getStorageConfig,
  getS3Client
} = require("../src/config/storage");

const {
  STSClient,
  GetCallerIdentityCommand
} = require("@aws-sdk/client-sts");

const {
  fromIni
} = require("@aws-sdk/credential-providers");

const storage = require("../src/services/storageService");

const {
  processImage
} = require("../src/services/imageProcessingService");

let passed = 0;

function pass(message) {
  passed++;
  console.log("PASS:", message);
}

async function upload(
  permission,
  buffer,
  contentType,
  overrides = {}
) {
  const form = new FormData();

  for (const [key, value] of Object.entries({
    ...permission.fields,
    ...overrides
  })) {
    form.append(key, value);
  }

  form.append(
    "file",
    new Blob([buffer], {
      type: contentType
    }),
    "test-image.png"
  );

  return fetch(permission.url, {
    method: "POST",
    body: form,
    signal: AbortSignal.timeout(30000),
    redirect: "error"
  });
}

async function expectRejected(
  response,
  violation = "policy"
) {
  const status = response.status;
  const body = await response.text();

  const code =
    body.match(/<Code>([^<]+)<\/Code>/)?.[1];

  console.log(
    "S3 rejection:",
    status,
    code || "UnknownError"
  );

  if (violation === "size") {
    const validSizeRejection =
      (
        status === 400 &&
        ["EntityTooLarge", "EntityTooSmall"].includes(code)
      ) ||
      (
        status === 403 &&
        code === "AccessDenied"
      );

    assert.ok(
      validSizeRejection,
      "Unexpected S3 size rejection: " + status + " " + code
    );

    return;
  }

  assert.equal(status, 403);

  assert.ok(
    ["AccessDenied", "SignatureDoesNotMatch"].includes(code),
    "Unexpected S3 policy rejection: " + code
  );
}

async function run() {
  assert.equal(env.NODE_ENV, "development");

  const config = getStorageConfig();

  assert.equal(config.enabled, true);
  assert.equal(config.profile, "beauty-ecommerce");
  assert.equal(config.accountId, "631292869783");

  const sts = new STSClient({
    region: config.region,
    credentials: fromIni({
      profile: config.profile
    })
  });

  const productId =
    new mongoose.Types.ObjectId().toString();

  const imageId =
    new mongoose.Types.ObjectId().toString();

  const pendingKey =
    `uploads/pending/${productId}/${imageId}`;

  const finalKey =
    `products/${productId}/${imageId}.webp`;

  const modifiedKey =
    `uploads/pending/${productId}/` +
    new mongoose.Types.ObjectId().toString();

  const cleanupKeys = new Set();

  try {
    const identity = await sts.send(
      new GetCallerIdentityCommand({})
    );

    assert.equal(
      identity.Arn,
      "arn:aws:iam::631292869783:user/beauty-ecommerce/BeautyEcommerceLocalDevelopment"
    );

    pass("Dedicated IAM identity verified");

    const image = await sharp({
      create: {
        width: 300,
        height: 200,
        channels: 3,
        background: "#ffffff"
      }
    }).png().toBuffer();

    const input = {
      pendingKey,
      contentType: "image/png",
      declaredSize: image.length
    };

    const permission =
      await storage.createUploadPermission(input);

    assert.equal(
      permission.fields.key,
      pendingKey
    );

    assert.equal(
      permission.fields["Content-Type"],
      "image/png"
    );

    assert.equal(permission.expiresIn, 300);

    assert.equal(
      new URL(permission.url).protocol,
      "https:"
    );

    pass("Presigned POST generated");

    const policy = JSON.parse(
      Buffer.from(
        permission.fields.Policy ||
        permission.fields.policy,
        "base64"
      ).toString("utf8")
    );

    assert.ok(
      policy.conditions.some(condition =>
        Array.isArray(condition) &&
        condition[0] === "content-length-range" &&
        condition[1] === image.length &&
        condition[2] === image.length
      )
    );

    pass("Exact upload size policy enforced");

    await assert.rejects(
      storage.createUploadPermission({
        ...input,
        pendingKey: "unauthorized/test.png"
      })
    );

    pass("Unsafe upload key rejected");

    await assert.rejects(
      storage.createUploadPermission({
        ...input,
        contentType: "image/svg+xml"
      })
    );

    pass("Unsupported MIME type rejected");

    await assert.rejects(
      storage.createUploadPermission({
        ...input,
        declaredSize: config.maxImageBytes + 1
      })
    );

    pass("Oversized upload request rejected");

    cleanupKeys.add(modifiedKey);

    await expectRejected(
      await upload(
        permission,
        image,
        "image/png",
        { key: modifiedKey }
      )
    );

    cleanupKeys.delete(modifiedKey);

    pass("S3 rejects modified object key");

    cleanupKeys.add(pendingKey);

    await expectRejected(
      await upload(
        permission,
        image,
        "image/jpeg",
        { "Content-Type": "image/jpeg" }
      )
    );

    pass("S3 rejects modified MIME field");

    await expectRejected(
      await upload(
        permission,
        Buffer.concat([
          image,
          Buffer.from([0])
        ]),
        "image/png"
      ),
      "size"
    );

    pass("S3 rejects incorrect file size");

    const response = await upload(
      permission,
      image,
      "image/png"
    );

    const responseBody = await response.text();

    assert.ok(
      [200, 201, 204].includes(response.status),
      `Upload failed: HTTP ${response.status}`
    );

    pass("Actual presigned POST upload successful");

    const downloaded =
      await storage.downloadPendingImage(input);

    assert.deepEqual(downloaded.buffer, image);

    assert.ok(downloaded.versionId);

    pass("Pending image downloaded and verified");

    const processed = await processImage(
      downloaded.buffer,
      "image/png"
    );

    assert.equal(processed.contentType, "image/webp");

    pass("Uploaded image decoded and converted");

    cleanupKeys.add(finalKey);

    await storage.saveVerifiedImage(
      finalKey,
      processed
    );

    pass("Verified WebP saved to permanent storage");

    await assert.rejects(
      storage.saveVerifiedImage(
        finalKey,
        processed
      ),
      error =>
        error.$metadata?.httpStatusCode === 412
    );

    pass("Existing permanent image cannot be overwritten");

    const preview =
      await storage.createPreviewUrl(finalKey);

    const previewResponse = await fetch(preview, {
      signal: AbortSignal.timeout(15000)
    });

    assert.equal(previewResponse.status, 200);

    const previewBytes = Buffer.from(
      await previewResponse.arrayBuffer()
    );

    assert.deepEqual(
      previewBytes,
      processed.buffer
    );

    pass("Signed private preview URL works");

    const anonymous = await fetch(
      `https://${config.bucket}.s3.${config.region}.amazonaws.com/${finalKey}`,
      {
        signal: AbortSignal.timeout(15000)
      }
    );

    assert.equal(anonymous.status, 403);

    await anonymous.body?.cancel();

    pass("Permanent image remains private");

  } finally {
    const failures = [];

    for (const key of cleanupKeys) {
      try {
        const result =
          await storage.deleteStorageObject(key);

        assert.equal(result.DeleteMarker, true);

        console.log("Cleanup PASS:", key);
      } catch (error) {
        failures.push(key);

        console.error(
          "Cleanup failed:",
          key,
          error.name
        );
      }
    }

    sts.destroy();
    getS3Client().destroy();

    assert.equal(
      failures.length,
      0,
      "Storage cleanup incomplete"
    );
  }

  console.log(
    `\nPresigned Storage Tests: ${passed} PASS`
  );
}

run().catch(error => {
  console.error(
    "Presigned Storage Test Failed:",
    error.name,
    error.message
  );

  process.exitCode = 1;
});
