const test = require("node:test");
const assert = require("node:assert/strict");

const {
  reserveInput,
  finalizeInput,
  getReservationDuration
} = require("../../src/validators/reservationValidation");

const {
  assertSameReservation,
  resolveFinalization
} = require("../../src/services/reservationLifecycle");

const service = require(
  "../../src/services/inventoryReservationService"
);

const input = {
  productId: "507f1f77bcf86cd799439011",
  reservationKey: "checkout-test-001",
  quantity: 2
};

const now = new Date("2026-01-01T10:00:00Z");

const active = {
  ...input,
  variantId: null,
  status: "active",
  expiresAt: new Date("2026-01-01T10:15:00Z")
};

test("Valid simple product reservation", () => {
  assert.ok(reserveInput.safeParse(input).success);
});

test("Valid variant reservation", () => {
  assert.ok(reserveInput.safeParse({
    ...input,
    variantId: "507f1f77bcf86cd799439012"
  }).success);
});

for (const quantity of [
  0, -1, 1.5, "2", 100000001
]) {
  test("Reject quantity: " + quantity, () => {
    assert.equal(
      reserveInput.safeParse({
        ...input,
        quantity
      }).success,
      false
    );
  });
}

for (const extra of [
  { status: "consumed" },
  { expiresAt: new Date() },
  { stockQuantity: 100 },
  { reservedQuantity: 10 },
  { adminId: input.productId }
]) {
  test("Reject client-controlled field: " +
    Object.keys(extra)[0], () => {
    assert.equal(
      reserveInput.safeParse({
        ...input,
        ...extra
      }).success,
      false
    );
  });
}

test("Reject invalid product ID", () => {
  assert.equal(reserveInput.safeParse({
    ...input,
    productId: "invalid"
  }).success, false);
});

test("Reject invalid reservation key", () => {
  assert.equal(reserveInput.safeParse({
    ...input,
    reservationKey: "invalid key"
  }).success, false);
});

test("Finalize accepts reservation key only", () => {
  assert.ok(finalizeInput.safeParse({
    reservationKey: input.reservationKey
  }).success);

  assert.equal(finalizeInput.safeParse({
    reservationKey: input.reservationKey,
    quantity: 100
  }).success, false);
});

test("Configurable reservation duration", () => {
  assert.equal(getReservationDuration("900"), 900);
  assert.equal(getReservationDuration("1800"), 1800);
});

for (const value of [
  "0", "59", "3601", "abc", "1.5", "-60"
]) {
  test("Reject duration: " + value, () => {
    assert.throws(() =>
      getReservationDuration(value)
    );
  });
}

test("Identical reservation replay accepted", () => {
  assert.doesNotThrow(() =>
    assertSameReservation(active, input)
  );
});

for (const changes of [
  { quantity: 3 },
  { productId: "507f1f77bcf86cd799439013" },
  { variantId: "507f1f77bcf86cd799439012" }
]) {
  test("Reject changed reservation replay: " +
    Object.keys(changes)[0], () => {
    assert.throws(() =>
      assertSameReservation(
        active,
        { ...input, ...changes }
      ),
      { code: "RESERVATION_KEY_CONFLICT" }
    );
  });
}

test("Consume active reservation", () => {
  assert.deepEqual(
    resolveFinalization(active, "consume", now),
    {
      alreadyApplied: false,
      status: "consumed",
      movementType: "sale"
    }
  );
});

test("Release active reservation", () => {
  assert.equal(
    resolveFinalization(active, "release", now)
      .movementType,
    "release"
  );
});

test("Cannot expire reservation prematurely", () => {
  assert.throws(() =>
    resolveFinalization(active, "expire", now),
    { code: "RESERVATION_NOT_EXPIRED" }
  );
});

const expired = {
  ...active,
  expiresAt: now
};

test("Expire reservation at expiry boundary", () => {
  assert.equal(
    resolveFinalization(expired, "expire", now)
      .status,
    "expired"
  );
});

test("Expired reservation cannot be consumed", () => {
  assert.throws(() =>
    resolveFinalization(expired, "consume", now),
    { code: "RESERVATION_EXPIRED" }
  );
});

for (const [status, action] of [
  ["consumed", "consume"],
  ["released", "release"],
  ["expired", "expire"]
]) {
  test("Idempotent finalization: " + status, () => {
    assert.equal(
      resolveFinalization({
        ...active,
        status
      }, action, now).alreadyApplied,
      true
    );
  });
}

for (const [status, action] of [
  ["consumed", "release"],
  ["consumed", "expire"],
  ["released", "consume"],
  ["released", "expire"],
  ["expired", "consume"],
  ["expired", "release"]
]) {
  test("Reject finalized transition: " +
    status + " -> " + action, () => {
    assert.throws(() =>
      resolveFinalization({
        ...active,
        status
      }, action, now),
      { code: "RESERVATION_ALREADY_FINALIZED" }
    );
  });
}

test("Reject unknown finalization action", () => {
  assert.throws(() =>
    resolveFinalization(active, "unknown", now),
    { code: "INVALID_RESERVATION_ACTION" }
  );
});

test("Invalid reserve rejected before DB access", async () => {
  await assert.rejects(
    service.reserve({ ...input, quantity: 0 }),
    { code: "INVALID_RESERVATION_INPUT" }
  );
});

test("Invalid consume rejected before DB access", async () => {
  await assert.rejects(
    service.consume({}),
    { code: "INVALID_RESERVATION_INPUT" }
  );
});

test("Invalid release rejected before DB access", async () => {
  await assert.rejects(
    service.release({}),
    { code: "INVALID_RESERVATION_INPUT" }
  );
});

test("Invalid expire rejected before DB access", async () => {
  await assert.rejects(
    service.expire({}),
    { code: "INVALID_RESERVATION_INPUT" }
  );
});

for (const options of [
  { limit: 0 },
  { limit: 101 },
  { limit: 1.5 },
  { dryRun: "false" }
]) {
  test("Reject invalid expiry options: " +
    JSON.stringify(options), async () => {
    await assert.rejects(
      service.expireDue(options),
      { code: "INVALID_EXPIRY_OPTIONS" }
    );
  });
}
