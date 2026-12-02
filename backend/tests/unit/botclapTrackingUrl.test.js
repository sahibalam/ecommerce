"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");

const {
  safeTrackingUrl
} = require("../../src/routes/botclapTracking.routes");

const env = {
  BOTCLAP_TRACKING_ALLOWED_HOSTS:
    "tracking.example.com,courier.example.com"
};

test("approved HTTPS tracking URL is accepted", () => {
  const url =
    "https://tracking.example.com/track/AWB123";

  assert.equal(safeTrackingUrl(url, env), url);
});

test("multiple approved hosts are supported", () => {
  const url =
    "https://courier.example.com/track/AWB123";

  assert.equal(safeTrackingUrl(url, env), url);
});

test("missing allowlist fails closed", () => {
  assert.equal(
    safeTrackingUrl(
      "https://tracking.example.com/track",
      {}
    ),
    null
  );
});

test("empty allowlist fails closed", () => {
  assert.equal(
    safeTrackingUrl(
      "https://tracking.example.com/track",
      { BOTCLAP_TRACKING_ALLOWED_HOSTS: "" }
    ),
    null
  );
});

test("missing tracking URLs remain optional", () => {
  for (const value of [null, undefined, ""]) {
    assert.equal(safeTrackingUrl(value, env), null);
  }
});

test("unsafe and unapproved tracking URLs are rejected", () => {
  const values = [
    "http://tracking.example.com/track",
    "https://unknown.example.com/track",
    "https://tracking.example.com.evil.example/track",
    "https://evil.tracking.example.com/track",
    "https://tracking.example.com./track",
    "https://tracking.example.com:8443/track",
    "https://tracking.example.com@evil.example/track",
    "https://user:password@tracking.example.com/track",
    "https://localhost/track",
    "https://127.0.0.1/track",
    "https://[::1]/track",
    "https://tracking.local/track",
    "javascript:alert(1)",
    "data:text/html,test",
    "not-a-url",
    "https://tracking.example.com/\ntrack",
    "https://tracking.example.com/ track",
    "https://tracking.example.com/\\track",
    "https://tracking.example.com/" + "a".repeat(500)
  ];

  for (const value of values) {
    assert.equal(
      safeTrackingUrl(value, env),
      null,
      `Unsafe URL accepted: ${value}`
    );
  }
});

test("allowlist normalization supports case and spacing", () => {
  const url =
    "https://tracking.example.com/track";

  assert.equal(
    safeTrackingUrl(url, {
      BOTCLAP_TRACKING_ALLOWED_HOSTS:
        " TRACKING.EXAMPLE.COM , courier.example.com "
    }),
    url
  );
});

test("IP addresses remain blocked even if allowlisted", () => {
  assert.equal(
    safeTrackingUrl("https://127.0.0.1/track", {
      BOTCLAP_TRACKING_ALLOWED_HOSTS: "127.0.0.1"
    }),
    null
  );
});
