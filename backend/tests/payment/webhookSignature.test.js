const test = require("node:test");
const assert = require("node:assert/strict");
const { createHmac } = require("node:crypto");

const {
  verifyWebhookSignature
} = require("../../src/services/webhookSignature");

const secret = "local-webhook-test-secret";

const body = Buffer.from(
  JSON.stringify({event:"payment.captured"})
);

const signature = createHmac("sha256",secret)
  .update(body)
  .digest("hex");

test("Valid webhook signature accepted", () => {
  assert.equal(
    verifyWebhookSignature(body,signature,secret),
    true
  );
});

test("Modified webhook body rejected", () => {
  assert.equal(
    verifyWebhookSignature(
      Buffer.from("{}"),signature,secret
    ),
    false
  );
});

test("Wrong webhook secret rejected", () => {
  assert.equal(
    verifyWebhookSignature(
      body,signature,"different-secret-value"
    ),
    false
  );
});

test("Parsed JSON instead of raw body rejected", () => {
  assert.equal(
    verifyWebhookSignature(
      JSON.parse(body),signature,secret
    ),
    false
  );
});

test("Malformed signature rejected", () => {
  assert.equal(
    verifyWebhookSignature(body,"invalid",secret),
    false
  );
});
