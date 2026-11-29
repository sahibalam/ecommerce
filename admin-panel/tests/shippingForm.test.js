import test from "node:test";
import assert from "node:assert/strict";

import {
  rupeesToPaise,
  shippingFormValues,
  shippingPayload
} from "../src/utils/shippingForm.js";

test("Exact rupee to paise conversion", () => {
  assert.equal(rupeesToPaise("49", 100000), 4900);
  assert.equal(rupeesToPaise("49.01", 100000), 4901);
  assert.equal(rupeesToPaise("0.10", 100000), 10);
});

test("Invalid monetary values rejected", () => {
  for (const value of [
    "", "-1", "49.999", "1e3", "abc", "Infinity"
  ]) {
    assert.throws(() =>
      rupeesToPaise(value, 100000)
    );
  }
});

test("Maximum charge enforced", () => {
  assert.throws(() =>
    rupeesToPaise("1001", 100000)
  );
});

test("Settings round trip preserves paise and revision", () => {
  const settings = {
    enabled: true,
    standardCharge: 4900,
    freeShippingEnabled: true,
    freeShippingThreshold: 99900,
    revision: 5
  };

  assert.deepEqual(
    shippingPayload(shippingFormValues(settings)),
    settings
  );
});

test("Zero free shipping threshold rejected", () => {
  assert.throws(() => shippingPayload({
    enabled: true,
    standardCharge: "49",
    freeShippingEnabled: true,
    freeShippingThreshold: "0",
    revision: 0
  }));
});
