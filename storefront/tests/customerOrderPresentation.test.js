import test from "node:test";
import assert from "node:assert/strict";

import {
  isOrderId,
  orderStatusLabel,
  paymentStatusLabel,
  formatOrderMoney,
  formatOrderDate,
  formatOrderDateTime,
  safeTrackingUrl,
  buildOrderTimeline,
  customerOrderError
} from "../src/utils/customerOrderPresentation.js";

test("Valid order ID accepted", () => {
  assert.equal(
    isOrderId("6b0bf637513d7d30534c7986"),
    true
  );
});

test("Invalid order IDs rejected", () => {
  for (const value of [
    null,
    undefined,
    "",
    "../admin/orders",
    "invalid",
    123
  ]) {
    assert.equal(isOrderId(value), false);
  }
});

test("Order status labels", () => {
  assert.equal(
    orderStatusLabel("shipped"),
    "Shipped"
  );

  assert.equal(
    orderStatusLabel("delivered"),
    "Delivered"
  );

  assert.equal(
    orderStatusLabel("cancelled"),
    "Cancelled"
  );
});

test("Unknown status handled safely", () => {
  assert.equal(
    orderStatusLabel("invalid"),
    "Unknown status"
  );
});

test("Payment status labels", () => {
  assert.equal(paymentStatusLabel("paid"), "Paid");

  assert.equal(
    paymentStatusLabel("refunded"),
    "Refunded"
  );
});

test("Paise converted to rupees correctly", () => {
  assert.equal(
    formatOrderMoney(149700),
    "₹1,497.00"
  );

  assert.equal(
    formatOrderMoney(0),
    "₹0.00"
  );

  assert.equal(
    formatOrderMoney(49999),
    "₹499.99"
  );
});

test("Invalid amounts handled safely", () => {
  for (const value of [
    null,
    undefined,
    -1,
    NaN,
    Infinity,
    1.5,
    "149700"
  ]) {
    assert.equal(formatOrderMoney(value), "—");
  }
});

test("Indian order date formatting", () => {
  assert.equal(
    formatOrderDate("2026-11-29T10:00:00.000Z"),
    "29 Nov 2026"
  );
});

test("Invalid date handled safely", () => {
  assert.equal(formatOrderDate(null), "—");
  assert.equal(formatOrderDate("invalid"), "—");
  assert.equal(formatOrderDateTime("invalid"), "—");
});

test("HTTPS tracking URL accepted", () => {
  const url = "https://example.com/track/TEST123";

  assert.equal(safeTrackingUrl(url), url);
});

test("Unsafe tracking URLs rejected", () => {
  for (const value of [
    null,
    "",
    "javascript:alert(1)",
    "http://example.com",
    "https://user:pass@example.com",
    "data:text/html,test",
    "//example.com",
    "/track/123"
  ]) {
    assert.equal(safeTrackingUrl(value), null);
  }
});

test("Shipped order timeline", () => {
  const steps = buildOrderTimeline({
    status: "shipped",
    timeline: [
      {
        to: "confirmed",
        changedAt: "2026-11-29T10:00:00Z"
      },
      {
        to: "shipped",
        changedAt: "2026-11-29T12:00:00Z"
      }
    ]
  });

  assert.deepEqual(
    steps.map(step => step.state),
    [
      "completed",
      "completed",
      "completed",
      "current",
      "pending"
    ]
  );

  assert.equal(
    steps[3].changedAt,
    "2026-11-29T12:00:00Z"
  );
});

test("Confirmed order timeline", () => {
  const steps = buildOrderTimeline({
    status: "confirmed",
    timeline: []
  });

  assert.deepEqual(
    steps.map(step => step.state),
    [
      "current",
      "pending",
      "pending",
      "pending",
      "pending"
    ]
  );
});

test("Delivered order timeline completed", () => {
  const steps = buildOrderTimeline({
    status: "delivered",
    timeline: []
  });

  assert.equal(steps.length, 5);

  assert.ok(
    steps.every(step => step.state === "completed")
  );
});

test("Cancelled order timeline", () => {
  const steps = buildOrderTimeline({
    status: "cancelled",
    timeline: [
      {
        to: "confirmed",
        changedAt: "2026-11-29T10:00:00Z"
      },
      {
        to: "cancelled",
        changedAt: "2026-11-29T11:00:00Z"
      }
    ]
  });

  assert.deepEqual(
    steps.map(step => step.status),
    ["confirmed", "cancelled"]
  );

  assert.equal(
    steps[1].state,
    "cancelled"
  );
});

test("Unknown order status does not show progress", () => {
  const steps = buildOrderTimeline({
    status: "invalid",
    timeline: []
  });

  assert.ok(
    steps.every(step => step.state === "pending")
  );
});

test("Missing order handled safely", () => {
  assert.equal(buildOrderTimeline(null).length, 5);
});

test("Customer-friendly not found message", () => {
  assert.equal(
    customerOrderError({
      response: { status: 404 }
    }),
    "This order could not be found."
  );
});

test("Internal server errors are not exposed", () => {
  assert.equal(
    customerOrderError({
      response: {
        status: 503,
        data: {
          message: "PRIVATE DATABASE ERROR"
        }
      }
    }),
    "Unable to load your orders. Please try again."
  );
});
