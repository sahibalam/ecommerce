const {
  GetObjectCommand,
  HeadObjectCommand,
  PutObjectCommand,
  DeleteObjectCommand
} = require("@aws-sdk/client-s3");

const {
  createPresignedPost
} = require("@aws-sdk/s3-presigned-post");

const {
  getSignedUrl
} = require("@aws-sdk/s3-request-presigner");

const {
  getStorageConfig,
  getS3Client
} = require("../config/storage");

const CatalogError = require("../utils/catalogError");

const allowedTypes = new Set([
  "image/jpeg",
  "image/png",
  "image/webp"
]);

const pendingPattern =
  /^uploads\/pending\/[a-f0-9]{24}\/[a-f0-9]{24}$/;

const finalPattern =
  /^products\/[a-f0-9]{24}\/[a-f0-9]{24}\.webp$/;

function invalid(message) {
  return new CatalogError(
    400,
    "INVALID_STORAGE_REQUEST",
    message
  );
}

function getContext() {
  const config = getStorageConfig();

  if (!config.enabled) {
    throw new CatalogError(
      503,
      "STORAGE_DISABLED",
      "Image storage is unavailable"
    );
  }

  return {
    config,
    client: getS3Client()
  };
}

async function createUploadPermission({
  pendingKey,
  contentType,
  declaredSize
}) {
  const { config, client } = getContext();

  if (
    typeof pendingKey !== "string" ||
    !pendingPattern.test(pendingKey)
  ) {
    throw invalid("Invalid upload key");
  }

  if (!allowedTypes.has(contentType)) {
    throw invalid("Unsupported image type");
  }

  if (
    !Number.isSafeInteger(declaredSize) ||
    declaredSize < 1 ||
    declaredSize > config.maxImageBytes
  ) {
    throw invalid("Invalid upload size");
  }

  const result = await createPresignedPost(
    client,
    {
      Bucket: config.bucket,
      Key: pendingKey,
      Expires: config.uploadExpirySeconds,

      Fields: {
        "Content-Type": contentType
      },

      Conditions: [
        ["eq", "$key", pendingKey],

        ["eq", "$Content-Type", contentType],

        [
          "content-length-range",
          declaredSize,
          declaredSize
        ]
      ]
    }
  );

  return {
    url: result.url,
    fields: result.fields,
    expiresIn: config.uploadExpirySeconds
  };
}

async function downloadPendingImage({
  pendingKey,
  contentType,
  declaredSize
}) {
  const { config, client } = getContext();

  if (!pendingPattern.test(pendingKey)) {
    throw invalid("Invalid pending image key");
  }

  if (
    !Number.isSafeInteger(declaredSize) ||
    declaredSize < 1 ||
    declaredSize > config.maxImageBytes
  ) {
    throw invalid("Invalid declared image size");
  }

  if (!allowedTypes.has(contentType)) {
    throw invalid("Unsupported image type");
  }

  const response = await client.send(
    new GetObjectCommand({
      Bucket: config.bucket,
      Key: pendingKey,
      ExpectedBucketOwner: config.accountId
    }),
    {
      abortSignal: AbortSignal.timeout(20000)
    }
  );

  const body = response.Body;

  try {
    if (
      response.ContentType !== contentType ||
      response.ContentLength !== declaredSize
    ) {
      throw invalid("Uploaded image metadata mismatch");
    }

    const chunks = [];
    let size = 0;

    for await (const chunk of body) {
      size += chunk.length;

      if (
        size > declaredSize ||
        size > config.maxImageBytes
      ) {
        throw invalid("Uploaded image exceeds size limit");
      }

      chunks.push(Buffer.from(chunk));
    }

    if (size !== declaredSize) {
      throw invalid("Uploaded image size mismatch");
    }

    return {
      buffer: Buffer.concat(chunks, size),
      versionId: response.VersionId
    };
  } finally {
    body?.destroy?.();
  }
}

async function saveVerifiedImage(finalKey, image) {
  const { config, client } = getContext();

  if (!finalPattern.test(finalKey)) {
    throw invalid("Invalid permanent image key");
  }

  if (
    !Buffer.isBuffer(image.buffer) ||
    image.contentType !== "image/webp" ||
    image.buffer.length < 1 ||
    image.buffer.length > config.maxImageBytes
  ) {
    throw invalid("Invalid processed image");
  }

  return client.send(
    new PutObjectCommand({
      Bucket: config.bucket,
      Key: finalKey,
      Body: image.buffer,
      ContentType: "image/webp",
      ContentLength: image.buffer.length,
      ServerSideEncryption: "AES256",
      CacheControl: "public, max-age=31536000, immutable",
      IfNoneMatch: "*",
      ExpectedBucketOwner: config.accountId
    }),
    {
      abortSignal: AbortSignal.timeout(20000)
    }
  );
}

async function verifyPermanentImage(finalKey) {
  const { config, client } = getContext();

  if (!finalPattern.test(finalKey)) {
    throw invalid("Invalid permanent image key");
  }

  let result;

  try {
    result = await client.send(
      new HeadObjectCommand({
        Bucket: config.bucket,
        Key: finalKey,
        ExpectedBucketOwner: config.accountId
      }),
      {
        abortSignal: AbortSignal.timeout(10000)
      }
    );
  } catch (error) {
    if (error.$metadata?.httpStatusCode === 404) {
      throw new CatalogError(
        409,
        "PRODUCT_IMAGE_MISSING",
        "A product image is missing from storage"
      );
    }

    throw new CatalogError(
      503,
      "PRODUCT_IMAGE_VERIFICATION_UNAVAILABLE",
      "Image storage verification is temporarily unavailable"
    );
  }

  if (
    result.ContentType !== "image/webp" ||
    !Number.isSafeInteger(result.ContentLength) ||
    result.ContentLength < 1 ||
    result.ContentLength > config.maxImageBytes ||
    result.ServerSideEncryption !== "AES256"
  ) {
    throw new CatalogError(
      409,
      "PRODUCT_IMAGE_INVALID",
      "A permanent product image has invalid storage metadata"
    );
  }

  return {
    key: finalKey,
    size: result.ContentLength,
    contentType: result.ContentType
  };
}

async function createPreviewUrl(finalKey) {
  const { config, client } = getContext();

  if (!finalPattern.test(finalKey)) {
    throw invalid("Invalid image preview key");
  }

  return getSignedUrl(
    client,
    new GetObjectCommand({
      Bucket: config.bucket,
      Key: finalKey,
      ResponseCacheControl: "private, no-store"
    }),
    {
      expiresIn: config.previewExpirySeconds
    }
  );
}

async function deleteStorageObject(key) {
  const { config, client } = getContext();

  if (
    !pendingPattern.test(key) &&
    !finalPattern.test(key)
  ) {
    throw invalid("Invalid storage deletion key");
  }

  return client.send(
    new DeleteObjectCommand({
      Bucket: config.bucket,
      Key: key,
      ExpectedBucketOwner: config.accountId
    }),
    {
      abortSignal: AbortSignal.timeout(20000)
    }
  );
}

module.exports = {
  createUploadPermission,
  downloadPendingImage,
  saveVerifiedImage,
  verifyPermanentImage,
  createPreviewUrl,
  deleteStorageObject
};
