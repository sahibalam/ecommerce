const test = require("node:test");
const assert = require("node:assert/strict");

const {
  PRODUCT_VERSION_HEADER,
  isValidProductVersion,
  parseProductVersion,
  getProductVersion,
  assertProductVersion,
  getVersionConflictDetails
} = require("../../src/utils/productVersion");

function expectError(operation, status, code) {
  assert.throws(operation, error => {
    assert.equal(error.statusCode, status);
    assert.equal(error.code, code);
    return true;
  });
}

test("Correct version header name", () => {
  assert.equal(
    PRODUCT_VERSION_HEADER,
    "X-Product-Version"
  );
});

for (const version of [
  0, 1, 5, 100, Number.MAX_SAFE_INTEGER
]) {
  test(`Valid numeric version ${version}`, () => {
    assert.equal(
      isValidProductVersion(version),
      true
    );

    assert.equal(
      parseProductVersion(String(version)),
      version
    );
  });
}

for (const value of [
  "",
  " ",
  "-1",
  "+1",
  "1.5",
  "01",
  "1e3",
  "NaN",
  "Infinity",
  "abc",
  "1, 2",
  " 1",
  "1 ",
  "9007199254740992",
  1,
  [],
  {}
]) {
  test(`Reject invalid header ${JSON.stringify(value)}`, () => {
    expectError(
      () => parseProductVersion(value),
      400,
      "INVALID_PRODUCT_VERSION"
    );
  });
}

for (const value of [undefined, null]) {
  test(`Reject missing header ${String(value)}`, () => {
    expectError(
      () => parseProductVersion(value),
      428,
      "PRODUCT_VERSION_REQUIRED"
    );
  });
}

test("Read initial product version zero", () => {
  assert.equal(
    getProductVersion({ __v: 0 }),
    0
  );
});

test("Read existing product version", () => {
  assert.equal(
    getProductVersion({ __v: 7 }),
    7
  );
});

for (const product of [
  null,
  {},
  { __v: null },
  { __v: -1 },
  { __v: 1.5 },
  { __v: "5" }
]) {
  test(`Reject invalid stored version ${JSON.stringify(product)}`, () => {
    expectError(
      () => getProductVersion(product),
      503,
      "PRODUCT_VERSION_UNAVAILABLE"
    );
  });
}

test("Matching version zero accepted", () => {
  assert.equal(
    assertProductVersion({ __v: 0 }, 0),
    0
  );
});

test("Matching existing version accepted", () => {
  assert.equal(
    assertProductVersion({ __v: 5 }, 5),
    5
  );
});

test("Stale client version rejected", () => {
  expectError(
    () => assertProductVersion({ __v: 6 }, 5),
    409,
    "PRODUCT_UPDATE_CONFLICT"
  );
});

test("Future client version rejected", () => {
  expectError(
    () => assertProductVersion({ __v: 5 }, 6),
    409,
    "PRODUCT_UPDATE_CONFLICT"
  );
});

test("Missing service version rejected", () => {
  expectError(
    () => assertProductVersion({ __v: 5 }),
    428,
    "PRODUCT_VERSION_REQUIRED"
  );
});

test("Invalid service version rejected", () => {
  expectError(
    () => assertProductVersion({ __v: 5 }, "5"),
    400,
    "INVALID_PRODUCT_VERSION"
  );
});

test("Conflict includes safe version details", () => {
  assert.throws(
    () => assertProductVersion({ __v: 8 }, 5),
    error => {
      assert.deepEqual(
        getVersionConflictDetails(error),
        {
          expectedVersion: 5,
          currentVersion: 8
        }
      );

      return true;
    }
  );
});

test("Unrelated errors expose no version details", () => {
  assert.deepEqual(
    getVersionConflictDetails(new Error("Internal")),
    {}
  );
});

test("Invalid conflict details are not exposed", () => {
  assert.deepEqual(
    getVersionConflictDetails({
      code: "PRODUCT_UPDATE_CONFLICT",
      expectedVersion: "5",
      currentVersion: 6
    }),
    {}
  );
});

test("Version validation does not modify product", () => {
  const product = Object.freeze({
    __v: 5,
    name: "Vitamin C Serum"
  });

  assertProductVersion(product, 5);

  assert.equal(product.__v, 5);
  assert.equal(product.name, "Vitamin C Serum");
});
