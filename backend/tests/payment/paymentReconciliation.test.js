const test = require("node:test");
const assert = require("node:assert/strict");

const {
  classifyPayments
} = require("../../src/services/paymentReconciliationService");

const attempt = {
  razorpayOrderId: "order_Test123",
  currency: "INR",
  amount: 57800
};

const base = {
  order_id: attempt.razorpayOrderId,
  currency: attempt.currency,
  amount: attempt.amount
};

test("Empty provider payments classified unpaid", () => {
  assert.equal(
    classifyPayments([], attempt),
    "unpaid"
  );
});

test("Failed payment classified unpaid", () => {
  assert.equal(
    classifyPayments([
      {...base, status: "failed"}
    ], attempt),
    "unpaid"
  );
});

test("Authorized payment must retain stock", () => {
  assert.equal(
    classifyPayments([
      {...base, status: "authorized"}
    ], attempt),
    "uncertain"
  );
});

test("Captured payment detected", () => {
  assert.equal(
    classifyPayments([{
      ...base,
      status: "captured",
      captured: true,
      amount_refunded: 0
    }], attempt),
    "captured"
  );
});

test("Incorrect payment amount rejected", () => {
  assert.equal(
    classifyPayments([{
      ...base,
      amount: 100,
      status: "captured",
      captured: true,
      amount_refunded: 0
    }], attempt),
    "uncertain"
  );
});

test("Incorrect payment order rejected", () => {
  assert.equal(
    classifyPayments([{
      ...base,
      order_id: "order_Other",
      status: "failed"
    }], attempt),
    "uncertain"
  );
});

test("Multiple captured payments require review", () => {
  const captured = {
    ...base,
    status: "captured",
    captured: true,
    amount_refunded: 0
  };

  assert.equal(
    classifyPayments([
      captured,
      captured
    ], attempt),
    "uncertain"
  );
});

test("Refunded payment requires review", () => {
  assert.equal(
    classifyPayments([{
      ...base,
      status: "refunded",
      amount_refunded: attempt.amount
    }], attempt),
    "uncertain"
  );
});

test("Malformed provider response rejected", () => {
  for (const value of [
    null,
    undefined,
    {},
    "invalid",
    [null]
  ]) {
    assert.equal(
      classifyPayments(value, attempt),
      "uncertain"
    );
  }
});
