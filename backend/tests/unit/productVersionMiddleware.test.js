const test = require("node:test");
const assert = require("node:assert/strict");
const express = require("express");
const request = require("supertest");

const requireProductVersion =
  require("../../src/middlewares/requireProductVersion");

function createApp() {
  const app = express();

  app.patch(
    "/product",
    requireProductVersion,
    (req, res) => {
      res.json({
        success: true,
        version: req.expectedProductVersion
      });
    }
  );

  return app;
}

test("Middleware accepts version zero", async () => {
  const response = await request(createApp())
    .patch("/product")
    .set("X-Product-Version", "0");

  assert.equal(response.status, 200);
  assert.equal(response.body.version, 0);
});

test("Middleware accepts existing version", async () => {
  const response = await request(createApp())
    .patch("/product")
    .set("X-Product-Version", "12");

  assert.equal(response.status, 200);
  assert.equal(response.body.version, 12);
});

test("Missing version returns HTTP 428", async () => {
  const response = await request(createApp())
    .patch("/product");

  assert.equal(response.status, 428);

  assert.equal(
    response.body.code,
    "PRODUCT_VERSION_REQUIRED"
  );
});

for (const value of [
  "-1",
  "1.5",
  "abc",
  "1, 2",
  "9007199254740992"
]) {
  test(`Invalid header rejected: ${value}`, async () => {
    const response = await request(createApp())
      .patch("/product")
      .set("X-Product-Version", value);

    assert.equal(response.status, 400);

    assert.equal(
      response.body.code,
      "INVALID_PRODUCT_VERSION"
    );
  });
}

test("Successful response is not cached", async () => {
  const response = await request(createApp())
    .patch("/product")
    .set("X-Product-Version", "5");

  assert.equal(
    response.headers["cache-control"],
    "no-store"
  );
});

test("Rejected response is not cached", async () => {
  const response = await request(createApp())
    .patch("/product");

  assert.equal(
    response.headers["cache-control"],
    "no-store"
  );
});
