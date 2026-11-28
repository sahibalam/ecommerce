import { test } from "node:test";
import assert from "node:assert/strict";

import {
  formatPrice,
  formatPriceRange
} from "../../src/utils/formatPrice.js";

import {
  getApiError
} from "../../src/utils/apiError.js";

test("Paise converted to rupees", () => {
  assert.equal(formatPrice(49900), "₹499");
});

test("Fractional rupee amount", () => {
  assert.equal(formatPrice(49950), "₹499.50");
});

test("Indian currency grouping", () => {
  assert.equal(formatPrice(12345600), "₹1,23,456");
});

test("Zero price formatting", () => {
  assert.equal(formatPrice(0), "₹0");
});

test("Single price range", () => {
  assert.equal(
    formatPriceRange({ min: 49900, max: 49900 }),
    "₹499"
  );
});

test("Variable product price range", () => {
  assert.equal(
    formatPriceRange({ min: 29900, max: 74900 }),
    "₹299 – ₹749"
  );
});

for (const value of [-1, 1.5, "49900", NaN, Infinity]) {
  test(`Invalid price rejected: ${value}`, () => {
    assert.throws(() => formatPrice(value));
  });
}

test("404 error message", () => {
  assert.match(
    getApiError({ response: { status: 404 } }),
    /could not be found/
  );
});

test("429 error message", () => {
  assert.match(
    getApiError({ response: { status: 429 } }),
    /Too many requests/
  );
});

test("Server error message", () => {
  assert.match(
    getApiError({ response: { status: 503 } }),
    /temporarily unavailable/
  );
});

test("Network error message", () => {
  assert.match(
    getApiError({ code: "ERR_NETWORK" }),
    /Unable to connect/
  );
});

test("Internal error details not exposed", () => {
  const message = getApiError(
    new Error("Private database information")
  );

  assert.equal(
    message,
    "Something went wrong. Please try again."
  );
});
