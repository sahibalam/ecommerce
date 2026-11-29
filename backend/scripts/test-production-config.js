
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const { spawnSync } = require("node:child_process");

const validConfig = {
  NODE_ENV: "production",

  MONGODB_URI:
    "mongodb://127.0.0.1:27017",

  MONGODB_DB_NAME:
    "beauty_brand_production",

  ADMIN_JWT_SECRET:
    crypto.randomBytes(64).toString("hex"),

  ADMIN_COOKIE_SECURE: "true",

  ADMIN_COOKIE_SAME_SITE: "lax",

  CORS_ORIGINS:
    "https://shop.example.com,https://admin.example.com",

  ADMIN_CORS_ORIGINS:
    "https://admin.example.com",

  ADMIN_ACCESS_TOKEN_TTL_SECONDS: "900",

  ADMIN_REFRESH_TOKEN_TTL_SECONDS: "604800",

  CUSTOMER_JWT_SECRET:
    crypto.randomBytes(64).toString("hex"),

  CUSTOMER_CORS_ORIGINS:
    "https://shop.example.com",

  CUSTOMER_COOKIE_SECURE: "true",

  CUSTOMER_COOKIE_SAME_SITE: "lax",

  CUSTOMER_ACCESS_TOKEN_TTL_SECONDS: "900",

  CUSTOMER_REFRESH_TOKEN_TTL_SECONDS: "604800",

  DNS_SERVERS: ""
};

function testConfig(label, overrides, expected) {
  const result = spawnSync(
    process.execPath,
    [
      "-e",
      'require("dotenv").config = () => ({ parsed: {} }); require("./src/config/env")'
    ],
    {
      cwd: process.cwd(),

      env: {
        ...Object.fromEntries(
          Object.entries(process.env).filter(([key]) =>
            ["PATH", "SYSTEMROOT", "WINDIR", "TEMP",
             "TMP", "COMSPEC"].includes(key.toUpperCase())
          )
        ),
        ...validConfig,
        ...overrides
      },

      encoding: "utf8",

      timeout: 10000
    }
  );

  assert.ifError(result.error);

  assert.equal(result.signal, null);

  assert.equal(
    result.status === 0,
    expected,
    label + " (exit status: " + result.status + ")"
  );

  console.log(label + ": PASS");
}

testConfig(
  "Valid Production Configuration",
  {},
  true
);

testConfig(
  "Missing JWT Secret Rejection",
  { ADMIN_JWT_SECRET: "" },
  false
);

testConfig(
  "Insecure Production Cookie Rejection",
  { ADMIN_COOKIE_SECURE: "false" },
  false
);

testConfig(
  "Missing MongoDB URI Rejection",
  { MONGODB_URI: "" },
  false
);

testConfig(
  "Invalid MongoDB URI Rejection",
  { MONGODB_URI: "invalid-uri" },
  false
);

testConfig(
  "Development Database Rejection",
  { MONGODB_DB_NAME: "beauty_ecommerce_dev" },
  false
);

testConfig(
  "Testing Database Rejection",
  { MONGODB_DB_NAME: "beauty_ecommerce_test" },
  false
);

testConfig(
  "Empty Database Name Rejection",
  { MONGODB_DB_NAME: "" },
  false
);

testConfig(
  "Missing Admin Origin Rejection",
  { ADMIN_CORS_ORIGINS: "" },
  false
);

testConfig(
  "Admin Origin Outside Allowlist Rejection",
  {
    ADMIN_CORS_ORIGINS:
      "https://unknown.example.com"
  },
  false
);

testConfig(
  "Wildcard Origin Rejection",
  {
    CORS_ORIGINS: "*",
    ADMIN_CORS_ORIGINS: "*"
  },
  false
);

testConfig(
  "Insecure HTTP Origin Rejection",
  {
    CORS_ORIGINS: "http://admin.example.com",
    ADMIN_CORS_ORIGINS: "http://admin.example.com"
  },
  false
);

testConfig(
  "Origin Path Rejection",
  {
    CORS_ORIGINS: "https://admin.example.com/login",
    ADMIN_CORS_ORIGINS:
      "https://admin.example.com/login"
  },
  false
);

testConfig(
  "Invalid Token Lifetime Rejection",
  {
    ADMIN_ACCESS_TOKEN_TTL_SECONDS: "3600",
    ADMIN_REFRESH_TOKEN_TTL_SECONDS: "3600"
  },
  false
);

testConfig(
  "Local Development Configuration",
  {
    NODE_ENV: "development",
    ADMIN_COOKIE_SECURE: "false",
    MONGODB_DB_NAME: "beauty_ecommerce_dev",
    CORS_ORIGINS:
      "http://localhost:5173,http://localhost:5174",
    ADMIN_CORS_ORIGINS:
      "http://localhost:5174",
    CUSTOMER_CORS_ORIGINS:
      "http://localhost:5173",
    CUSTOMER_COOKIE_SECURE: "false"
  },
  true
);


testConfig(
  "Insecure Production Customer Cookie Rejection",
  { CUSTOMER_COOKIE_SECURE: "false" },
  false
);

testConfig(
  "Overlapping Customer And Admin Origin Rejection",
  {
    CUSTOMER_CORS_ORIGINS:
      "https://admin.example.com"
  },
  false
);

testConfig(
  "Customer Origin Outside Allowlist Rejection",
  {
    CUSTOMER_CORS_ORIGINS:
      "https://unknown.example.com"
  },
  false
);

testConfig(
  "Missing Customer Origin Rejection",
  { CUSTOMER_CORS_ORIGINS: "" },
  false
);

testConfig(
  "Shared Admin And Customer JWT Secret Rejection",
  {
    CUSTOMER_JWT_SECRET:
      validConfig.ADMIN_JWT_SECRET
  },
  false
);

testConfig(
  "Invalid Customer JWT Secret Rejection",
  { CUSTOMER_JWT_SECRET: "invalid-secret" },
  false
);

testConfig(
  "Invalid Customer Token Lifetime Rejection",
  {
    CUSTOMER_ACCESS_TOKEN_TTL_SECONDS: "3600",
    CUSTOMER_REFRESH_TOKEN_TTL_SECONDS: "3600"
  },
  false
);

testConfig(
  "Insecure Customer SameSite None Rejection",
  {
    NODE_ENV: "development",
    CUSTOMER_COOKIE_SECURE: "false",
    CUSTOMER_COOKIE_SAME_SITE: "none"
  },
  false
);

console.log(
  "ALL PRODUCTION CONFIGURATION TESTS PASSED"
);
