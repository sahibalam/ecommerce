"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");

const {
  safeTrackingUrl
} = require(
  "../../src/services/botclapOrderNotificationResolver"
);

test("valid HTTPS tracking link is accepted", () => {
  const url = "https://tracking.example.com/track/AWB123";

  assert.equal(safeTrackingUrl(url), url);
});

test("missing tracking link remains optional", () => {
  assert.equal(safeTrackingUrl(null), null);
  assert.equal(safeTrackingUrl(""), null);
  assert.equal(safeTrackingUrl(undefined), null);
});

test("insecure and malformed tracking links are rejected", () => {
  for (const value of [
    "http://tracking.example.com",
    "javascript:alert(1)",
    "data:text/html,test",
    "not-a-url",
    "https://localhost/track",
    "https://127.0.0.1/track",
    "https://user:password@example.com/track",
    "https://tracking.local/track",
    "https://example.com/\ntrack",
    "https://example.com/" + "a".repeat(500)
  ]) {
    assert.equal(safeTrackingUrl(value), null);
  }
});
