const test = require("node:test");
const assert = require("node:assert/strict");
const { createHmac } = require("node:crypto");

const {
  verifyPaymentSignature
} = require("../../src/services/paymentSignature");

const secret = "local-test-secret-not-real";
const orderId = "order_Test123";
const paymentId = "pay_Test456";

const signature = createHmac("sha256", secret)
  .update(orderId + "|" + paymentId)
  .digest("hex");

test("Valid payment signature accepted", () => {
  assert.equal(verifyPaymentSignature(
    orderId,paymentId,signature,secret
  ),true);
});

test("Incorrect order rejected", () => {
  assert.equal(verifyPaymentSignature(
    "order_Other",paymentId,signature,secret
  ),false);
});

test("Incorrect payment rejected", () => {
  assert.equal(verifyPaymentSignature(
    orderId,"pay_Other",signature,secret
  ),false);
});

test("Incorrect secret rejected", () => {
  assert.equal(verifyPaymentSignature(
    orderId,paymentId,signature,"wrong-secret"
  ),false);
});

test("Malformed signatures rejected", () => {
  for(const value of [
    null,undefined,"","invalid","a".repeat(63),
    "g".repeat(64),123
  ]) {
    assert.equal(verifyPaymentSignature(
      orderId,paymentId,value,secret
    ),false);
  }
});
