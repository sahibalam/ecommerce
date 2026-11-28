const test = require("node:test");
const assert = require("node:assert/strict");

const {
  calculateMovement,
  getAvailableStock
} = require("../../src/services/inventoryCalculation");

const {
  normalizeSku,
  assertSkuAvailable
} = require("../../src/services/skuService");

const state = {
  stockQuantity: 100,
  reservedQuantity: 15
};

test("Available stock calculation", () => {
  assert.equal(getAvailableStock(100, 15), 85);
});

test("Legacy stock defaults to zero reserved", () => {
  assert.equal(getAvailableStock(100), 100);
});

const validCases = [
  ["restock", 20, 120, 15, 105],
  ["return", 5, 105, 15, 90],
  ["damage", -5, 95, 15, 80],
  ["expiry", -5, 95, 15, 80],
  ["adjustment", 10, 110, 15, 95],
  ["adjustment", -10, 90, 15, 75],
  ["reserve", 10, 100, 25, 75],
  ["release", 5, 100, 10, 90],
  ["sale", 5, 95, 10, 85],
  ["reserve", 85, 100, 100, 0],
  ["release", 15, 100, 0, 100],
  ["sale", 15, 85, 0, 85]
];

for (const [
  type,
  quantity,
  stock,
  reserved,
  available
] of validCases) {
  test(type + ": " + quantity, () => {
    const result = calculateMovement(
      state, type, quantity
    );

    assert.equal(result.stockAfter, stock);
    assert.equal(result.reservedAfter, reserved);
    assert.equal(result.availableAfter, available);
  });
}

const invalidCases = [
  ["reserve", 86],
  ["release", 16],
  ["sale", 16],
  ["damage", -86],
  ["expiry", -101],
  ["adjustment", -101],
  ["restock", -1],
  ["return", -1],
  ["damage", 1],
  ["expiry", 1],
  ["reserve", -1],
  ["release", -1],
  ["sale", -1],
  ["adjustment", 0],
  ["adjustment", 1.5],
  ["restock", 100000000],
  ["opening", 10],
  ["unknown", 10]
];

for (const [type, quantity] of invalidCases) {
  test("Reject " + type + ": " + quantity, () => {
    assert.throws(() =>
      calculateMovement(state, type, quantity)
    );
  });
}

test("Opening stock", () => {
  const result = calculateMovement(
    {
      stockQuantity: 0,
      reservedQuantity: 0
    },
    "opening",
    50
  );

  assert.equal(result.availableAfter, 50);
});

test("Reject invalid existing inventory", () => {
  assert.throws(() => getAvailableStock(5, 6));
});

test("Calculation does not mutate input", () => {
  const original = { ...state };

  calculateMovement(state, "reserve", 5);

  assert.deepEqual(state, original);
});

test("SKU normalization", () => {
  assert.equal(
    normalizeSku(" serum-30 "),
    "SERUM-30"
  );
});

for (const value of [
  "",
  "A",
  "INVALID SKU",
  "A/B",
  null,
  "A".repeat(81)
]) {
  test("Reject invalid SKU: " + String(value), () => {
    assert.throws(() => normalizeSku(value));
  });
}

test("SKU validation requires active transaction", async () => {
  await assert.rejects(
    assertSkuAvailable("SERUM-30", null)
  );
});
