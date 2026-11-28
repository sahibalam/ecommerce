import { test } from "node:test";
import assert from "node:assert/strict";
import { validateEnv } from "../../src/config/validateEnv.js";

const source = {
  VITE_API_BASE_URL: "http://localhost:5000/api/v1",
  VITE_APP_NAME: "Beauty Commerce",
  VITE_BRAND_NAME: "Test Beauty",
  VITE_CURRENCY: "INR",
  VITE_LOCALE: "en-IN"
};

test("Development environment accepted", () => {
  const env = validateEnv(source);
  assert.equal(env.API_BASE_URL, source.VITE_API_BASE_URL);
  assert.equal(env.BRAND_NAME, "Test Beauty");
  assert.equal(env.IS_PRODUCTION, false);
});

test("Production HTTPS API accepted", () => {
  const env = validateEnv({
    ...source,
    VITE_API_BASE_URL: "https://api.example.invalid/api/v1"
  }, true);

  assert.equal(env.IS_PRODUCTION, true);
});

test("Configuration is immutable", () => {
  assert.equal(Object.isFrozen(validateEnv(source)), true);
});

test("Trailing slash normalized", () => {
  const env = validateEnv({
    ...source,
    VITE_API_BASE_URL: source.VITE_API_BASE_URL + "/"
  });

  assert.equal(env.API_BASE_URL, source.VITE_API_BASE_URL);
});

for (const url of [
  "",
  "invalid-url",
  "ftp://example.com/api/v1",
  "https://example.com",
  "https://example.com/api/v2",
  "https://user:password@example.com/api/v1",
  "https://example.com/api/v1?token=test",
  "https://example.com/api/v1#test"
]) {
  test(`Reject invalid API URL: ${url}`, () => {
    assert.throws(() => validateEnv({
      ...source,
      VITE_API_BASE_URL: url
    }));
  });
}

for (const url of [
  "http://localhost:5000/api/v1",
  "https://localhost/api/v1",
  "https://127.0.0.1/api/v1",
  "https://0.0.0.0/api/v1",
  "https://[::1]/api/v1",
  "http://example.com/api/v1"
]) {
  test(`Reject unsafe production URL: ${url}`, () => {
    assert.throws(() => validateEnv({
      ...source,
      VITE_API_BASE_URL: url
    }, true));
  });
}

test("Unsupported currency rejected", () => {
  assert.throws(() => validateEnv({
    ...source,
    VITE_CURRENCY: "USD"
  }));
});

test("Empty branding rejected", () => {
  assert.throws(() => validateEnv({
    ...source,
    VITE_BRAND_NAME: " "
  }));
});
