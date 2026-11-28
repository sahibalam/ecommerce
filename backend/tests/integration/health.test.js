const { test } = require("node:test");
const assert = require("node:assert/strict");
const request = require("supertest");

const app = require("../../src/app");
const env = require("../../src/config/env");

test("Root endpoint returns success", async () => {
  const response = await request(app).get("/");

  assert.equal(response.status, 200);
  assert.equal(response.body.success, true);
});

test("Health endpoint returns healthy status", async () => {
  const response = await request(app)
    .get(`/api/${env.API_VERSION}/health`);

  assert.equal(response.status, 200);
  assert.equal(response.body.success, true);
  assert.equal(response.body.data.status, "healthy");
});

test("Unknown endpoint returns 404", async () => {
  const response = await request(app)
    .get("/unknown-endpoint");

  assert.equal(response.status, 404);
  assert.equal(response.body.success, false);
  assert.equal(
    response.body.code,
    "ROUTE_NOT_FOUND"
  );
});

test("Security headers are enabled", async () => {
  const response = await request(app).get("/");

  assert.equal(response.status, 200);
  assert.equal(
    response.headers["x-content-type-options"],
    "nosniff"
  );

  assert.equal(
    response.headers["x-powered-by"],
    undefined
  );
});

test("Unauthorized CORS origin is rejected", async () => {
  const response = await request(app)
    .get("/")
    .set("Origin", "https://unauthorized.example");

  assert.equal(response.status, 403);
});