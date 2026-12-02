
const dotenv = require("dotenv");
const { z } = require("zod");
const { isIP } = require("node:net");

dotenv.config({ quiet: true });
function parseOrigins(value) {
  return value
    .split(",")
    .map(origin => origin.trim())
    .filter(Boolean);
}

function isValidOrigin(origin, production) {
  try {
    const url = new URL(origin);

    if (url.origin !== origin) {
      return false;
    }

    if (production) {
      return url.protocol === "https:";
    }

    return ["http:", "https:"].includes(
      url.protocol
    );

  } catch {
    return false;
  }
}
const envSchema = z.object({
  CUSTOMER_PHONE_VERIFICATION_ENABLED: z
    .enum(["true", "false"])
    .default("false")
    .transform(value => value === "true"),

  DEMO_MODE: z
    .enum(["true", "false"])
    .default("false")
    .transform(value => value === "true"),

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

ADMIN_CORS_ORIGINS: z.string().default(""),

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
    ),

  // Admin Authentication

  ADMIN_JWT_SECRET: z
    .string()
    .regex(/^[a-f0-9]{128}$/, "Invalid admin JWT secret")
    .or(z.literal(""))
    .default(""),

  ADMIN_ACCESS_TOKEN_TTL_SECONDS: z.coerce
    .number()
    .int()
    .min(60)
    .max(3600)
    .default(900),

  ADMIN_REFRESH_TOKEN_TTL_SECONDS: z.coerce
    .number()
    .int()
    .min(3600)
    .max(2592000)
    .default(604800),

  ADMIN_BCRYPT_ROUNDS: z.coerce
    .number()
    .int()
    .min(10)
    .max(14)
    .default(12),

  ADMIN_LOGIN_MAX_ATTEMPTS: z.coerce
    .number()
    .int()
    .min(3)
    .max(20)
    .default(5),

  ADMIN_LOGIN_WINDOW_SECONDS: z.coerce
    .number()
    .int()
    .min(60)
    .max(86400)
    .default(900),

  ADMIN_COOKIE_SECURE: z
    .enum(["true", "false"])
    .default("false")
    .transform((value) => value === "true"),

  ADMIN_COOKIE_SAME_SITE: z
    .enum(["strict", "lax", "none"])
    .default("lax")
,
  CUSTOMER_CORS_ORIGINS: z.string().default(""),

  CUSTOMER_JWT_SECRET: z.string()
    .regex(/^[a-f0-9]{128}$/)
    .or(z.literal(""))
    .default(""),

  CUSTOMER_ACCESS_TOKEN_TTL_SECONDS:
    z.coerce.number().int().min(60).max(3600)
      .default(900),

  CUSTOMER_REFRESH_TOKEN_TTL_SECONDS:
    z.coerce.number().int().min(3600).max(2592000)
      .default(604800),

  CUSTOMER_BCRYPT_ROUNDS:
    z.coerce.number().int().min(12).max(14)
      .default(12),

  CUSTOMER_LOGIN_MAX_ATTEMPTS:
    z.coerce.number().int().min(3).max(30)
      .default(10),

  CUSTOMER_LOGIN_WINDOW_SECONDS:
    z.coerce.number().int().min(60).max(86400)
      .default(900),

  CUSTOMER_COOKIE_SECURE:
    z.enum(["true", "false"])
      .default("false")
      .transform(value => value === "true"),

  CUSTOMER_COOKIE_SAME_SITE:
    z.enum(["strict", "lax", "none"])
      .default("lax")

}).superRefine((data, ctx) => {
    const production =
    data.NODE_ENV === "production";

  const demo = production && data.DEMO_MODE;

  const globalOrigins =
    parseOrigins(data.CORS_ORIGINS);

  const adminOrigins =
    parseOrigins(data.ADMIN_CORS_ORIGINS);

  function addIssue(field, message) {
    ctx.addIssue({
      code: "custom",
      path: [field],
      message
    });
  }

  if (
    globalOrigins.some(
      origin => !isValidOrigin(origin, production)
    )
  ) {
    addIssue(
      "CORS_ORIGINS",
      "Invalid application origin configuration"
    );
  }

  if (
    adminOrigins.some(
      origin => !isValidOrigin(origin, production)
    )
  ) {
    addIssue(
      "ADMIN_CORS_ORIGINS",
      "Invalid admin origin configuration"
    );
  }

  if (
    adminOrigins.some(
      origin => !globalOrigins.includes(origin)
    )
  ) {
    addIssue(
      "ADMIN_CORS_ORIGINS",
      "Admin origins must exist in CORS_ORIGINS"
    );
  }

  const customerOrigins =
    parseOrigins(data.CUSTOMER_CORS_ORIGINS);

  if (customerOrigins.some(origin =>
    !isValidOrigin(origin, production) ||
    !globalOrigins.includes(origin) ||
    adminOrigins.includes(origin)
  )) {
    addIssue(
      "CUSTOMER_CORS_ORIGINS",
      "Invalid or overlapping customer origins"
    );
  }

  if (
    data.CUSTOMER_JWT_SECRET &&
    data.CUSTOMER_JWT_SECRET === data.ADMIN_JWT_SECRET
  ) {
    addIssue(
      "CUSTOMER_JWT_SECRET",
      "Customer and admin secrets must differ"
    );
  }

  if (
    data.CUSTOMER_JWT_SECRET &&
    !customerOrigins.length
  ) {
    addIssue(
      "CUSTOMER_CORS_ORIGINS",
      "Customer origins are required"
    );
  }

  if (
    data.CUSTOMER_COOKIE_SAME_SITE === "none" &&
    !data.CUSTOMER_COOKIE_SECURE
  ) {
    addIssue(
      "CUSTOMER_COOKIE_SAME_SITE",
      "SameSite none requires secure cookies"
    );
  }

  if (
    data.CUSTOMER_REFRESH_TOKEN_TTL_SECONDS <=
    data.CUSTOMER_ACCESS_TOKEN_TTL_SECONDS
  ) {
    addIssue(
      "CUSTOMER_REFRESH_TOKEN_TTL_SECONDS",
      "Refresh lifetime must exceed access lifetime"
    );
  }

  if (
    production &&
    data.CUSTOMER_JWT_SECRET &&
    !data.CUSTOMER_COOKIE_SECURE
  ) {
    addIssue(
      "CUSTOMER_COOKIE_SECURE",
      "Secure customer cookies required in production"
    );
  }

  if (data.DEMO_MODE && !production) {
    addIssue(
      "DEMO_MODE",
      "Demo mode requires production runtime"
    );
  }

  if (demo) {
    if (!data.CUSTOMER_JWT_SECRET) {
      addIssue(
        "CUSTOMER_JWT_SECRET",
        "Customer authentication required in demo mode"
      );
    }

    if (process.env.RAZORPAY_ENABLED !== "false") {
      const approvedTestPayment =
        process.env.RAZORPAY_ENABLED === "true" &&
        process.env.RAZORPAY_DEMO_TEST_ENABLED === "true" &&
        process.env.RAZORPAY_MODE === "test" &&
        /^rzp_test_[a-zA-Z0-9]+$/.test(
          process.env.RAZORPAY_TEST_KEY_ID || ""
        ) &&
        (process.env.RAZORPAY_TEST_KEY_SECRET || "").length >= 16;

      if (!approvedTestPayment) {
        addIssue(
          "RAZORPAY_ENABLED",
          "Only explicitly enabled Razorpay test payments are allowed in demo mode"
        );
      }
    }
  }

  if (production) {
    if (!adminOrigins.length) {
      addIssue(
        "ADMIN_CORS_ORIGINS",
        "Admin origins are required in production"
      );
    }

    if (
      !data.MONGODB_URI ||
      !/^mongodb(?:\+srv)?:\/\//.test(
        data.MONGODB_URI
      )
    ) {
      addIssue(
        "MONGODB_URI",
        "Valid MongoDB URI is required in production"
      );
    }

    if (
      !process.env.MONGODB_DB_NAME?.trim() ||
      (!demo &&
        /(^|[_-])(dev|development|test|testing)([_-]|$)/i
          .test(data.MONGODB_DB_NAME)) ||
      (demo &&
        data.MONGODB_DB_NAME !== "beauty_ecommerce_dev") ||
      ["admin", "local", "config"].includes(
        data.MONGODB_DB_NAME.toLowerCase()
      )
    ) {
      addIssue(
        "MONGODB_DB_NAME",
        "Explicit production database name is required"
      );
    }
  }
  if (data.NODE_ENV === "production") {
    if (!data.ADMIN_JWT_SECRET) {
      ctx.addIssue({
        code: "custom",
        path: ["ADMIN_JWT_SECRET"],
        message: "Admin JWT secret is required in production"
      });
    }

    if (!data.ADMIN_COOKIE_SECURE) {
      ctx.addIssue({
        code: "custom",
        path: ["ADMIN_COOKIE_SECURE"],
        message: "Secure cookies are required in production"
      });
    }
  }

  if (
    data.ADMIN_COOKIE_SAME_SITE === "none" &&
    !data.ADMIN_COOKIE_SECURE
  ) {
    ctx.addIssue({
      code: "custom",
      path: ["ADMIN_COOKIE_SAME_SITE"],
      message: "SameSite none requires secure cookies"
    });
  }

  if (
    data.ADMIN_REFRESH_TOKEN_TTL_SECONDS <=
    data.ADMIN_ACCESS_TOKEN_TTL_SECONDS
  ) {
    ctx.addIssue({
      code: "custom",
      path: ["ADMIN_REFRESH_TOKEN_TTL_SECONDS"],
      message: "Refresh token lifetime must exceed access token lifetime"
    });
  }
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

  CUSTOMER_CORS_ORIGINS: parseOrigins(
    result.data.CUSTOMER_CORS_ORIGINS
  ),

  CORS_ORIGINS: parseOrigins(
    result.data.CORS_ORIGINS
  ),

  ADMIN_CORS_ORIGINS: parseOrigins(
    result.data.ADMIN_CORS_ORIGINS
  )
};

module.exports = env;
