import test from "node:test";
import assert from "node:assert/strict";

import {
  rupeesToPaise,
  paiseToRupees,
  parseGstRate,
  calculatePricing
} from "../src/utils/productPricing.js";

for (const [input, expected] of [
  ["0", 0],
  ["0.01", 1],
  ["0.29", 29],
  ["1.1", 110],
  ["499.99", 49999],
  [" 749.00 ", 74900],
  ["10000000.00", 1000000000]
]) {
  test(`Convert rupees ${input} to paise`, () => {
    assert.equal(rupeesToPaise(input), expected);
  });
}

for (const input of [
  "",
  "-1",
  "1.001",
  "1e3",
  "NaN",
  "Infinity",
  "1,000",
  "10000000.01"
]) {
  test(`Reject invalid amount ${input}`, () => {
    assert.throws(() => rupeesToPaise(input));
  });
}

test("Convert stored paise to rupees", () => {
  assert.equal(paiseToRupees(49999), "499.99");
  assert.equal(paiseToRupees(1), "0.01");
  assert.equal(paiseToRupees(0), "0.00");
});

test("Reject invalid stored prices", () => {
  for (const value of [-1, 1.5, null, "100"]) {
    assert.throws(() => paiseToRupees(value));
  }
});

test("Blank GST remains unconfigured", () => {
  assert.equal(parseGstRate(""), null);
});

test("Explicit zero GST remains zero", () => {
  assert.equal(parseGstRate("0"), 0);
});

test("Accept fractional GST rate", () => {
  assert.equal(parseGstRate("12.50"), 12.5);
});

test("Reject invalid GST rates", () => {
  for (const value of ["-1", "101", "5.555", "abc"]) {
    assert.throws(() => parseGstRate(value));
  }
});

test("Calculate inclusive GST and discount", () => {
  const result = calculatePricing({
    mrp: "1000",
    sellingPrice: "590",
    gstRate: "18"
  });

  assert.equal(result.sellingPrice, 59000);
  assert.equal(result.taxableAmount, 50000);
  assert.equal(result.gstAmount, 9000);
  assert.equal(result.discountPaise, 41000);
  assert.equal(result.discountPercent, 41);
});

test("Zero GST inclusive calculation", () => {
  const result = calculatePricing({
    mrp: "500",
    sellingPrice: "400",
    gstRate: "0"
  });

  assert.equal(result.taxableAmount, 40000);
  assert.equal(result.gstAmount, 0);
});

test("Unknown GST does not invent tax amount", () => {
  const result = calculatePricing({
    mrp: "500",
    sellingPrice: "400",
    gstRate: ""
  });

  assert.equal(result.taxableAmount, null);
  assert.equal(result.gstAmount, null);
});

test("Reject selling price greater than MRP", () => {
  assert.throws(() => calculatePricing({
    mrp: "100",
    sellingPrice: "101",
    gstRate: ""
  }));
});

test("Tax rounding preserves customer total", () => {
  const result = calculatePricing({
    mrp: "499.99",
    sellingPrice: "499.99",
    gstRate: "18"
  });

  assert.equal(
    result.taxableAmount + result.gstAmount,
    result.sellingPrice
  );
});

test("Zero MRP avoids division by zero", () => {
  const result = calculatePricing({
    mrp: "0",
    sellingPrice: "0",
    gstRate: "0"
  });

  assert.equal(result.discountPercent, 0);
});
