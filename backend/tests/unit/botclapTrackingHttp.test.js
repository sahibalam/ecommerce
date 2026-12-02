"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const request = require("supertest");

// Disable tracking in this test process only.
// No .env or production configuration modification.
process.env.BOTCLAP_TRACKING_ENABLED = "false";

const app = require("../../src/app");
const env = require("../../src/config/env");

const limiter = require(
  "../../src/middlewares/botclapTrackingRateLimit"
);

const basePath =
  `/api/${env.API_VERSION}/integrations/botclap/tracking`;

const payload = {
  integrationId: "a".repeat(24),
  clientId: "b".repeat(24),
  wabaId: "123456789",
  phoneNumber: "919876543210"
};

function resetLimiter() {
  limiter.resetKey("::ffff:127.0.0.1");
  limiter.resetKey("127.0.0.1");
  limiter.resetKey("::/56");
}

test("actual tracking HTTP middleware security", async t => {

  await t.test(
    "disabled tracking returns 503",
    async () => {
      const response = await request(app)
        .post(basePath + "/latest")
        .send(payload);

      assert.equal(response.status, 503);

      assert.deepEqual(response.body, {
        success: false,
        authorized: false,
        code: "TRACKING_DISABLED"
      });

      assert.equal(
        response.headers["cache-control"],
        "no-store"
      );
    }
  );

  await t.test(
    "JSON request exceeding 8 KB returns 413",
    async () => {
      const response = await request(app)
        .post(basePath + "/latest")
        .send({
          ...payload,
          padding: "a".repeat(9000)
        });

      assert.equal(response.status, 413);
      assert.equal(response.body.success, false);
      assert.equal(response.body.code, "TRACKING_BODY_TOO_LARGE");
    }
  );

  await t.test(
    "malformed JSON returns 400",
    async () => {
      const response = await request(app)
        .post(basePath + "/latest")
        .set("Content-Type", "application/json")
        .send('{"invalid":');

      assert.equal(response.status, 400);
      assert.equal(response.body.success, false);
    }
  );

  await t.test(
    "JSON request below 8 KB reaches disabled handler",
    async () => {
      const response = await request(app)
        .post(basePath + "/latest")
        .send({
          ...payload,
          padding: "a".repeat(7000)
        });

      assert.equal(response.status, 503);

      assert.equal(
        response.body.code,
        "TRACKING_DISABLED"
      );
    }
  );

  await t.test(
    "all three tracking endpoints remain disabled",
    async () => {
      for (const action of [
        "latest",
        "orders",
        "details"
      ]) {
        const response = await request(app)
          .post(basePath + "/" + action)
          .send(payload);

        assert.equal(response.status, 503);

        assert.equal(
          response.body.code,
          "TRACKING_DISABLED"
        );
      }
    }
  );

  await t.test(
    "rate limit is enforced across tracking endpoints",
    async () => {
      resetLimiter();

      // Supertest uses a local loopback connection.
      // Derive the actual remaining allowance from
      // the first response rather than assuming a
      // completely fresh rate-limit counter.
      const first = await request(app)
        .post(basePath + "/latest")
        .send(payload);

      assert.equal(first.status, 503);

      const header = first.headers["ratelimit"];

      assert.ok(header, "Missing RateLimit header");

      const match = header.match(
        /(?:^|[;,]\s*)r=(\d+)/
      );

      assert.ok(match, "Missing remaining allowance");

      const remaining = Number(match[1]);

      assert.ok(remaining >= 0);
      assert.ok(remaining <= 119);

      const policy = first.headers["ratelimit-policy"];

      assert.ok(policy, "Missing RateLimit-Policy");
      assert.match(policy, /q=120(?:;|,|$)/);
      assert.match(policy, /w=60(?:;|,|$)/);

      for (let i = 0; i < remaining; i++) {
        const action = i % 2 === 0
          ? "orders"
          : "latest";

        const response = await request(app)
          .post(basePath + "/" + action)
          .send(payload);

        assert.equal(
          response.status,
          503,
          `Request ${i + 1} unexpectedly blocked`
        );
      }

      const blocked = await request(app)
        .post(basePath + "/details")
        .send(payload);

      assert.equal(blocked.status, 429);

      assert.deepEqual(blocked.body, {
        success: false,
        authorized: false,
        code: "TRACKING_RATE_LIMIT"
      });

      assert.equal(
        blocked.headers["cache-control"],
        "no-store"
      );

      assert.ok(blocked.headers["retry-after"]);
    }
  );

  await t.test(
    "rate-limited tracking does not block root endpoint",
    async () => {
      const response = await request(app).get("/");

      assert.equal(response.status, 200);
      assert.equal(response.body.success, true);
    }
  );

  await t.test(
    "rate limiter executes before body parser",
    async () => {
      const response = await request(app)
        .post(basePath + "/latest")
        .send({
          padding: "a".repeat(9000)
        });

      // Rate limiter is already exhausted.
      // 429 must take priority over 413.
      assert.equal(response.status, 429);

      assert.equal(
        response.body.code,
        "TRACKING_RATE_LIMIT"
      );
    }
  );

});
