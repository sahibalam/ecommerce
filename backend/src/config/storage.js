const { z } = require("zod");

const env = require("./env");

const { S3Client } = require("@aws-sdk/client-s3");

const {
  fromIni
} = require("@aws-sdk/credential-providers");

const schema = z.object({
  STORAGE_ENABLED: z
    .enum(["true", "false"])
    .default("false"),

  STORAGE_REGION: z
    .string()
    .regex(/^[a-z]{2}(?:-[a-z]+)+-\d+$/)
    .default("ap-south-1"),

  STORAGE_BUCKET: z.string().default(""),

  STORAGE_ACCOUNT_ID: z.string().default(""),

  STORAGE_AWS_PROFILE: z.string().default(""),

  STORAGE_MAX_IMAGE_BYTES: z.coerce
    .number()
    .int()
    .min(1024)
    .max(5242880)
    .default(5242880),

  STORAGE_UPLOAD_EXPIRY_SECONDS: z.coerce
    .number()
    .int()
    .min(60)
    .max(300)
    .default(300),

  STORAGE_SESSION_EXPIRY_SECONDS: z.coerce
    .number()
    .int()
    .min(300)
    .max(1800)
    .default(900),

  STORAGE_PREVIEW_EXPIRY_SECONDS: z.coerce
    .number()
    .int()
    .min(60)
    .max(900)
    .default(600)
});

function parseStorageConfig(
  input,
  nodeEnv = env.NODE_ENV
) {
  const result = schema.safeParse(input);

  if (!result.success) {
    throw new Error("Invalid storage configuration");
  }

  const data = result.data;

  const enabled =
    data.STORAGE_ENABLED === "true";

  if (enabled) {
    if (
      !/^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/
        .test(data.STORAGE_BUCKET)
    ) {
      throw new Error("Invalid storage bucket");
    }

    if (
      !/^\d{12}$/.test(data.STORAGE_ACCOUNT_ID)
    ) {
      throw new Error("Invalid storage account");
    }

    if (
      data.STORAGE_SESSION_EXPIRY_SECONDS <=
      data.STORAGE_UPLOAD_EXPIRY_SECONDS
    ) {
      throw new Error(
        "Upload session must outlive upload permission"
      );
    }

    if (nodeEnv === "development") {
      if (
        data.STORAGE_AWS_PROFILE !== "beauty-ecommerce" ||
        data.STORAGE_ACCOUNT_ID !== "631292869783" ||
        data.STORAGE_REGION !== "ap-south-1" ||
        data.STORAGE_BUCKET !==
          "beauty-ecommerce-dev-assets-631292869783"
      ) {
        throw new Error(
          "Unsafe development storage configuration"
        );
      }
    }

    if (nodeEnv === "production") {
      if (
        data.STORAGE_AWS_PROFILE ||
        process.env.AWS_PROFILE
      ) {
        throw new Error(
          "Local AWS profiles are prohibited in production"
        );
      }

      if (
        /(^|-)(dev|development|test|testing)(-|$)/
          .test(data.STORAGE_BUCKET) &&
        !(
          env.DEMO_MODE === true &&
          data.STORAGE_BUCKET ===
            "beauty-ecommerce-dev-assets-631292869783" &&
          data.STORAGE_ACCOUNT_ID === "631292869783" &&
          data.STORAGE_REGION === "ap-south-1"
        )
      ) {
        throw new Error(
          "Development bucket prohibited in production"
        );
      }
    }
  }

  return Object.freeze({
    enabled,
    region: data.STORAGE_REGION,
    bucket: data.STORAGE_BUCKET,
    accountId: data.STORAGE_ACCOUNT_ID,
    profile: data.STORAGE_AWS_PROFILE,
    maxImageBytes: data.STORAGE_MAX_IMAGE_BYTES,
    uploadExpirySeconds:
      data.STORAGE_UPLOAD_EXPIRY_SECONDS,
    sessionExpirySeconds:
      data.STORAGE_SESSION_EXPIRY_SECONDS,
    previewExpirySeconds:
      data.STORAGE_PREVIEW_EXPIRY_SECONDS
  });
}

let client;

function getStorageConfig() {
  return parseStorageConfig(process.env);
}

function getS3Client() {
  const config = getStorageConfig();

  if (!config.enabled) {
    throw new Error("Image storage is disabled");
  }

  if (env.NODE_ENV === "test") {
    throw new Error(
      "Live storage is prohibited in unit tests"
    );
  }

  if (!client) {
    const options = {
      region: config.region,
      maxAttempts: 3
    };

    if (env.NODE_ENV === "development") {
      options.credentials = fromIni({
        profile: config.profile
      });
    }

    client = new S3Client(options);
  }

  return client;
}

module.exports = {
  parseStorageConfig,
  getStorageConfig,
  getS3Client
};
