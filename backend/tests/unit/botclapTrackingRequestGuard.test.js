"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const request = require("supertest");
const zlib = require("node:zlib");

process.env.BOTCLAP_TRACKING_ENABLED = "false";

const app = require("../../src/app");
const env = require("../../src/config/env");

const guard = require(
  "../../src/middlewares/botclapTrackingRequestGuard"
);

const base =
  `/api/${env.API_VERSION}/integrations/botclap/tracking`;

function rejected(response, status, code) {
  assert.equal(response.status, status);

  assert.deepEqual(response.body, {
    success: false,
    authorized: false,
    code
  });

  assert.equal(
    response.headers["cache-control"],
    "no-store"
  );
}

test("GET tracking request is rejected", async () => {
  const response = await request(app)
    .get(base + "/latest");

  rejected(response, 405, "METHOD_NOT_ALLOWED");

  assert.equal(response.headers.allow, "POST");
});

test("PUT tracking request is rejected", async () => {
  const response = await request(app)
    .put(base + "/latest")
    .send({});

  rejected(response, 405, "METHOD_NOT_ALLOWED");
});

test("DELETE tracking request is rejected", async () => {
  const response = await request(app)
    .delete(base + "/latest");

  rejected(response, 405, "METHOD_NOT_ALLOWED");
});

test("URL-encoded tracking request is rejected early", async () => {
  const response = await request(app)
    .post(base + "/latest")
    .type("form")
    .send({ phoneNumber: "919876543210" });

  rejected(response, 415, "INVALID_CONTENT_TYPE");
});

test("large URL-encoded request cannot reach global parser", async () => {
  const response = await request(app)
    .post(base + "/orders")
    .type("form")
    .send({ padding: "a".repeat(20000) });

  rejected(response, 415, "INVALID_CONTENT_TYPE");
});

test("plain text tracking request is rejected", async () => {
  const response = await request(app)
    .post(base + "/latest")
    .type("text")
    .send("track order");

  rejected(response, 415, "INVALID_CONTENT_TYPE");
});

test("multipart tracking request is rejected", async () => {
  const response = await request(app)
    .post(base + "/latest")
    .field("phoneNumber", "919876543210");

  rejected(response, 415, "INVALID_CONTENT_TYPE");
});

test("missing content type is rejected", async () => {
  const response = await request(app)
    .post(base + "/latest");

  rejected(response, 415, "INVALID_CONTENT_TYPE");
});

test("vendor JSON content type is rejected", async () => {
  const response = await request(app)
    .post(base + "/latest")
    .set("Content-Type", "application/vnd.test+json")
    .send("{}");

  rejected(response, 415, "INVALID_CONTENT_TYPE");
});

test("unsupported JSON charset is rejected", async () => {
  const response = await request(app)
    .post(base + "/latest")
    .set("Content-Type", "application/json; charset=iso-8859-1")
    .send("{}");

  rejected(response, 415, "INVALID_CONTENT_TYPE");
});

test("compressed JSON body is rejected", async () => {
  const response = await request(app)
    .post(base + "/latest")
    .set("Content-Type", "application/json")
    .set("Content-Encoding", "gzip")
    .send(zlib.gzipSync(Buffer.from("{}")));

  rejected(response, 415, "UNSUPPORTED_CONTENT_ENCODING");
});

test("unsupported content encoding is rejected", async () => {
  const response = await request(app)
    .post(base + "/latest")
    .set("Content-Type", "application/json")
    .set("Content-Encoding", "unknown")
    .send("{}");

  rejected(response, 415, "UNSUPPORTED_CONTENT_ENCODING");
});

test("oversized JSON body is rejected before parsing", async () => {
  const response = await request(app)
    .post(base + "/latest")
    .send({ padding: "a".repeat(9000) });

  rejected(response, 413, "TRACKING_BODY_TOO_LARGE");
});

test("valid JSON reaches disabled tracking handler", async () => {
  const response = await request(app)
    .post(base + "/latest")
    .send({});

  rejected(response, 503, "TRACKING_DISABLED");
});

test("UTF-8 JSON remains supported", async () => {
  const response = await request(app)
    .post(base + "/orders")
    .set("Content-Type", "application/json; charset=utf-8")
    .send("{}");

  rejected(response, 503, "TRACKING_DISABLED");
});

test("identity content encoding remains supported", async () => {
  const response = await request(app)
    .post(base + "/details")
    .set("Content-Encoding", "identity")
    .send({});

  rejected(response, 503, "TRACKING_DISABLED");
});

test("malformed JSON is rejected by parser", async () => {
  const response = await request(app)
    .post(base + "/latest")
    .set("Content-Type", "application/json")
    .send('{"invalid":');

  assert.equal(response.status, 400);
});

test("JSON primitive is rejected by strict parser", async () => {
  const response = await request(app)
    .post(base + "/latest")
    .set("Content-Type", "application/json")
    .send('"invalid"');

  assert.equal(response.status, 400);
});

test("exactly 8192 bytes reaches tracking handler", async () => {
  const body = JSON.stringify({
    padding: "a".repeat(8178)
  });

  assert.equal(Buffer.byteLength(body), 8192);

  const response = await request(app)
    .post(base + "/latest")
    .set("Content-Type", "application/json")
    .send(body);

  rejected(response, 503, "TRACKING_DISABLED");
});

test("8193 bytes is rejected", async () => {
  const body = JSON.stringify({
    padding: "a".repeat(8179)
  });

  assert.equal(Buffer.byteLength(body), 8193);

  const response = await request(app)
    .post(base + "/latest")
    .set("Content-Type", "application/json")
    .send(body);

  rejected(response, 413, "TRACKING_BODY_TOO_LARGE");
});

test("invalid declared content length fails closed", () => {
  for (const value of ["-1", "abc", "1.5", "1,2"]) {
    const headers = {
      "Content-Type": "application/json",
      "Content-Length": value
    };

    const req = {
      method: "POST",
      get(name) {
        return headers[name];
      }
    };

    const res = {
      set() {},
      status(code) {
        assert.equal(code, 400);
        return this;
      },
      json(body) {
        assert.equal(body.code, "INVALID_CONTENT_LENGTH");
      }
    };

    guard(req, res, () => {
      assert.fail("Invalid request reached next middleware");
    });
  }
});

test("root endpoint remains unaffected", async () => {
  const response = await request(app).get("/");

  assert.equal(response.status, 200);
  assert.equal(response.body.success, true);
});
