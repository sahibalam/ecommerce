const { test } = require("node:test");

const assert = require("node:assert/strict");

const {
  RECOVERY_GRACE_MS,
  retryDelay,
  validateLimit,
  validFinalKey,
  validPendingKey,
  eligibleUploadFilter
} = require("../../src/services/imageRecoveryService");

const productId = "507f1f77bcf86cd799439011";
const imageId = "507f1f77bcf86cd799439012";

const record = {
  productId,
  imageId,
  key: `products/${productId}/${imageId}.webp`,
  pendingKey: `uploads/pending/${productId}/${imageId}`
};

test("Accept exact permanent image key", () => {
  assert.equal(validFinalKey(record), true);
});

test("Reject unrelated permanent key", () => {
  assert.equal(
    validFinalKey({
      ...record,
      key: `products/${imageId}/${productId}.webp`
    }),
    false
  );
});

test("Reject arbitrary permanent prefix", () => {
  assert.equal(
    validFinalKey({
      ...record,
      key: "branding/example.webp"
    }),
    false
  );
});

test("Reject invalid permanent identifier", () => {
  assert.equal(
    validFinalKey({
      productId: "invalid",
      imageId,
      key: `products/invalid/${imageId}.webp`
    }),
    false
  );
});

test("Accept exact pending key", () => {
  assert.equal(validPendingKey(record), true);
});

test("Reject unrelated pending key", () => {
  assert.equal(
    validPendingKey({
      ...record,
      pendingKey: `uploads/pending/${imageId}/${productId}`
    }),
    false
  );
});

test("Reject permanent key as pending key", () => {
  assert.equal(
    validPendingKey({
      ...record,
      pendingKey: record.key
    }),
    false
  );
});

test("Recovery applies ten minute grace period", () => {
  const now = new Date("2026-01-01T12:00:00Z");

  const filter = eligibleUploadFilter(now);

  assert.equal(
    filter.expiresAt.$lte.getTime(),
    now.getTime() - RECOVERY_GRACE_MS
  );
});

test("Pending uploads are eligible after expiry", () => {
  assert.ok(
    eligibleUploadFilter().$or.some(
      item => item.status === "pending"
    )
  );
});

test("Processing uploads are never selected", () => {
  assert.ok(
    eligibleUploadFilter().$or.every(
      item => item.status !== "processing"
    )
  );
});

test("Failed uploads require cleanup flag", () => {
  const item = eligibleUploadFilter().$or.find(
    item => item.status === "failed"
  );

  assert.equal(item.cleanupRequired, true);
});

test("Completed uploads require cleanup flag", () => {
  const item = eligibleUploadFilter().$or.find(
    item => item.status === "completed"
  );

  assert.equal(item.cleanupRequired, true);
});

test("First retry after 30 seconds", () => {
  assert.equal(retryDelay(1), 30000);
});

test("Second retry after 60 seconds", () => {
  assert.equal(retryDelay(2), 60000);
});

test("Third retry after 120 seconds", () => {
  assert.equal(retryDelay(3), 120000);
});

test("Retry delay capped at one hour", () => {
  assert.equal(retryDelay(100), 3600000);
});

for (const limit of [1, 20, 100]) {
  test(`Accept batch size ${limit}`, () => {
    assert.equal(validateLimit(limit), limit);
  });
}

for (const limit of [0, -1, 101, 1.5, "20"]) {
  test(`Reject batch size ${limit}`, () => {
    assert.throws(() => validateLimit(limit));
  });
}
