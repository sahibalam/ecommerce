import test from "node:test";
import assert from "node:assert/strict";

import {
  money,
  safeTrackingUrl,
  buildStatusInput
} from "../src/utils/orderPresentation.js";

test("Format integer paise", () => {
  assert.equal(money(57800), "₹578.00");
});

test("Reject unsafe tracking links", () => {
  for (const url of [
    "javascript:alert(1)",
    "http://example.com",
    "https://user:pass@example.com",
    "",
    null
  ]) {
    assert.equal(safeTrackingUrl(url), null);
  }
});

test("Accept HTTPS tracking URL", () => {
  assert.equal(
    safeTrackingUrl("https://example.com/track/123"),
    "https://example.com/track/123"
  );
});

test("Processing update includes order version", () => {
  assert.deepEqual(
    buildStatusInput({
      nextStatus: "processing",
      version: 0
    }, " Test note ", {}),
    {
      status: "processing",
      version: 0,
      note: "Test note"
    }
  );
});

test("Shipment update includes courier and AWB", () => {
  const input = buildStatusInput({
    nextStatus: "shipped",
    version: 2
  }, "", {
    courier: "Test Courier",
    awbNumber: "AWB123",
    trackingUrl: ""
  });

  assert.deepEqual(input.shipment, {
    courier: "Test Courier",
    awbNumber: "AWB123"
  });
});

test("Reject invalid shipment", () => {
  assert.throws(() => buildStatusInput({
    nextStatus: "shipped",
    version: 2
  }, "", {
    courier: "Courier",
    awbNumber: "",
    trackingUrl: ""
  }));
});

test("Reject missing order version", () => {
  assert.throws(() => buildStatusInput({
    nextStatus: "processing"
  }, "", {}));
});

test("Reject terminal order mutation", () => {
  assert.throws(() => buildStatusInput({
    nextStatus: null,
    version: 4
  }, "", {}));
});
