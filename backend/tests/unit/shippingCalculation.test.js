const test = require("node:test");
const assert = require("node:assert/strict");

const {
  calculateShipping
} = require("../../src/services/shippingCalculation");

const {
  shippingSettingsSchema
} = require("../../src/validators/shippingValidation");

const settings = {
  enabled: true,
  standardCharge: 4900,
  freeShippingEnabled: true,
  freeShippingThreshold: 99900,
  currency: "INR",
  country: "India",
  revision: 0
};

test("499 rupees plus shipping equals 548 rupees", () => {
  const result = calculateShipping(49900, settings);

  assert.equal(result.shippingCharge, 4900);
  assert.equal(result.totalPayable, 54800);
  assert.equal(result.remainingForFreeShipping, 50000);
});

test("Free shipping threshold boundary", () => {
  assert.equal(
    calculateShipping(99899, settings).shippingCharge,
    4900
  );

  assert.equal(
    calculateShipping(99900, settings).shippingCharge,
    0
  );

  assert.equal(
    calculateShipping(150000, settings).shippingCharge,
    0
  );
});

test("Disabled free shipping charges standard rate", () => {
  assert.equal(
    calculateShipping(150000, {
      ...settings,
      freeShippingEnabled: false
    }).shippingCharge,
    4900
  );
});

test("Zero standard charge is supported", () => {
  assert.equal(
    calculateShipping(49900, {
      ...settings,
      standardCharge: 0
    }).totalPayable,
    49900
  );
});

test("Disabled shipping blocks checkout", () => {
  assert.throws(() => calculateShipping(49900, {
    ...settings,
    enabled: false
  }));
});

test("Missing shipping configuration rejected", () => {
  assert.throws(() => calculateShipping(49900, null));
});

test("Invalid subtotals rejected", () => {
  for (const value of [
    -1, 0, 0.5, NaN, Infinity, "49900"
  ]) {
    assert.throws(() =>
      calculateShipping(value, settings)
    );
  }
});

test("Invalid shipping configuration rejected", () => {
  assert.throws(() => calculateShipping(49900, {
    ...settings,
    standardCharge: -1
  }));

  assert.throws(() => calculateShipping(49900, {
    ...settings,
    currency: "USD"
  }));
});

const input = {
  enabled: true,
  standardCharge: 4900,
  freeShippingEnabled: true,
  freeShippingThreshold: 99900,
  revision: 0
};

test("Valid settings accepted", () => {
  assert.equal(
    shippingSettingsSchema.safeParse(input).success,
    true
  );
});

test("Negative and fractional charges rejected", () => {
  for (const standardCharge of [-1, 49.5]) {
    assert.equal(
      shippingSettingsSchema.safeParse({
        ...input,
        standardCharge
      }).success,
      false
    );
  }
});

test("Invalid threshold rejected", () => {
  assert.equal(
    shippingSettingsSchema.safeParse({
      ...input,
      freeShippingThreshold: 0
    }).success,
    false
  );
});

test("Mass assignment rejected", () => {
  assert.equal(
    shippingSettingsSchema.safeParse({
      ...input,
      country: "USA",
      updatedBy: "attacker"
    }).success,
    false
  );
});

test("Revision is mandatory", () => {
  const { revision, ...missing } = input;

  assert.equal(
    shippingSettingsSchema.safeParse(missing).success,
    false
  );
});
