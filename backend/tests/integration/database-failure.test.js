const { test, after } = require("node:test");
const assert = require("node:assert/strict");
const request = require("supertest");
const express = require("express");

// Isolated test environment.
// Real MongoDB Atlas connection will not be used.
process.env.NODE_ENV = "test";
process.env.MONGODB_URI = "";
process.env.MONGODB_DB_NAME = "beauty_ecommerce_dev";
process.env.DNS_SERVERS = "";

const app = require("../../src/app");
const env = require("../../src/config/env");

const requireDatabase = require(
  "../../src/middlewares/requireDatabase"
);

const {
  getDatabaseStatus,
  disconnectDatabase
} = require("../../src/config/database");

const api = `/api/${env.API_VERSION}`;

test("Root endpoint works without database", async () => {
  const response = await request(app).get("/");

  assert.equal(response.status, 200);
  assert.equal(response.body.success, true);
});

test("Health endpoint works without database", async () => {
  const response = await request(app).get(`${api}/health`);

  assert.equal(response.status, 200);
  assert.equal(response.body.data.status, "healthy");
});

test("Readiness returns 503 when database is unavailable", async () => {
  const response = await request(app).get(
    `${api}/health/ready`
  );

  assert.equal(response.status, 503);
  assert.equal(response.body.success, false);
  assert.equal(response.body.code, "SERVICE_NOT_READY");
  assert.equal(response.body.data.database, "unavailable");
  assert.equal(response.headers["cache-control"], "no-store");
});

test("Database middleware returns 503 and blocks route", async () => {
  const testApp = express();

  let routeExecuted = false;

  testApp.get(
    "/protected-test",
    requireDatabase,
    (req, res) => {
      routeExecuted = true;
      res.json({ success: true });
    }
  );

  const response = await request(testApp).get(
    "/protected-test"
  );

  assert.equal(response.status, 503);
  assert.equal(response.body.success, false);
  assert.equal(response.body.code, "DATABASE_UNAVAILABLE");
  assert.equal(routeExecuted, false);
});

test("Database errors do not expose sensitive details", async () => {
  const response = await request(app).get(
    `${api}/health/ready`
  );

  const body = JSON.stringify(response.body);

  assert.equal(response.status, 503);

  assert.equal(body.includes("MONGODB_URI"), false);
  assert.equal(body.includes("mongodb+srv://"), false);
  assert.equal(body.includes("beauty_ecommerce_dev"), false);
  assert.equal(body.includes("stack"), false);
});

test("Application remains healthy after database failure", async () => {
  const response = await request(app).get(`${api}/health`);

  assert.equal(response.status, 200);
  assert.equal(response.body.data.status, "healthy");
  assert.equal(getDatabaseStatus().connected, false);
});

after(async () => {
  await disconnectDatabase();
});