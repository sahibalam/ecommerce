const dotenv = require("dotenv");
const { z } = require("zod");
const { isIP } = require("node:net");

dotenv.config({ quiet: true });

const envSchema = z.object({
  NODE_ENV: z
    .enum(["development", "test", "production"])
    .default("development"),

  PORT: z.coerce
    .number()
    .int()
    .min(1)
    .max(65535)
    .default(5000),

  APP_NAME: z.string().default("beauty-ecommerce"),

  API_VERSION: z.string().default("v1"),

  CORS_ORIGINS: z.string().default(""),

  MONGODB_URI: z.string().default(""),

  MONGODB_DB_NAME: z
    .string()
    .min(1)
    .default("beauty_ecommerce_dev"),

  MONGODB_MAX_POOL_SIZE: z.coerce
    .number()
    .int()
    .min(1)
    .max(100)
    .default(5),

  MONGODB_SERVER_SELECTION_TIMEOUT_MS: z.coerce
    .number()
    .int()
    .min(1000)
    .max(60000)
    .default(10000),

  DNS_SERVERS: z
    .string()
    .default("")
    .transform((value) =>
      value
        .split(",")
        .map((server) => server.trim())
        .filter(Boolean)
    )
    .refine(
      (servers) => servers.every((server) => isIP(server) !== 0),
      "DNS servers must be valid IP addresses"
    )
});

const result = envSchema.safeParse(process.env);

if (!result.success) {
  console.error(
    "Invalid environment configuration:",
    result.error.issues.map((issue) => ({
      field: issue.path.join("."),
      message: issue.message
    }))
  );

  throw new Error("Invalid environment configuration");
}

const env = {
  ...result.data,

  CORS_ORIGINS: result.data.CORS_ORIGINS
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean)
};

module.exports = env;