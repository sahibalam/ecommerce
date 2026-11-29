const test = require("node:test");
const assert = require("node:assert/strict");

const Order = require("../../src/models/Order");
const Hold = require("../../src/models/CheckoutReservation");

const {
  findImageRetentionReason
} = require("../../src/services/orderImageRetentionService");

const key =
  "products/507f1f77bcf86cd799439011/" +
  "507f1f77bcf86cd799439012.webp";

const session = {};

function mockExists(t, Model, expected, result) {
  return t.mock.method(Model, "exists", filter => {
    assert.deepEqual(filter, expected);

    return {
      async session(value) {
        assert.equal(value, session);
        return result;
      }
    };
  });
}

const orderFilter = {
  "items.imageSnapshot.key": key
};

const holdFilter = {
  status: "reserved",
  "snapshot.items.imageSnapshot.key": key
};

test("Purchased image is retained", async t => {
  mockExists(t, Order, orderFilter, { _id: "order" });

  const hold = t.mock.method(Hold, "exists", () => {
    throw new Error("Unexpected reservation lookup");
  });

  assert.equal(
    await findImageRetentionReason(key, session),
    "IMAGE_RETAINED_FOR_ORDER"
  );

  assert.equal(hold.mock.callCount(), 0);
});

test("Reserved checkout image is protected", async t => {
  mockExists(t, Order, orderFilter, null);

  mockExists(t, Hold, holdFilter, {
    _id: "reservation"
  });

  assert.equal(
    await findImageRetentionReason(key, session),
    "IMAGE_RESERVED_FOR_CHECKOUT"
  );
});

test("Unreferenced image is eligible for cleanup", async t => {
  mockExists(t, Order, orderFilter, null);
  mockExists(t, Hold, holdFilter, null);

  assert.equal(
    await findImageRetentionReason(key, session),
    null
  );
});

test("Order lookup includes all fulfillment statuses", async t => {
  mockExists(t, Order, orderFilter, {
    _id: "historical-order"
  });

  assert.equal(
    await findImageRetentionReason(key, session),
    "IMAGE_RETAINED_FOR_ORDER"
  );
});

test("Reserved lookup does not exclude expired timestamps", async t => {
  mockExists(t, Order, orderFilter, null);
  mockExists(t, Hold, holdFilter, { _id: "hold" });

  assert.equal(
    await findImageRetentionReason(key, session),
    "IMAGE_RESERVED_FOR_CHECKOUT"
  );
});

test("Reject unsafe image keys", async () => {
  for (const invalid of [
    null,
    "",
    "uploads/pending/example",
    "https://example.com/image.webp",
    "products/invalid.webp"
  ]) {
    await assert.rejects(
      findImageRetentionReason(invalid, session)
    );
  }
});

test("Catalog transaction session is mandatory", async () => {
  await assert.rejects(
    findImageRetentionReason(key, null)
  );
});

test("Order lookup failure prevents deletion eligibility", async t => {
  t.mock.method(Order, "exists", () => ({
    async session() {
      throw new Error("Database unavailable");
    }
  }));

  await assert.rejects(
    findImageRetentionReason(key, session),
    /Database unavailable/
  );
});

test("Reservation lookup failure prevents deletion eligibility", async t => {
  mockExists(t, Order, orderFilter, null);

  t.mock.method(Hold, "exists", () => ({
    async session() {
      throw new Error("Database unavailable");
    }
  }));

  await assert.rejects(
    findImageRetentionReason(key, session),
    /Database unavailable/
  );
});

test("Order image lookup index is declared", () => {
  assert.ok(
    Order.schema.indexes().some(
      ([fields]) =>
        fields["items.imageSnapshot.key"] === 1
    )
  );
});

test("Reservation image lookup index is declared", () => {
  assert.ok(
    Hold.schema.indexes().some(
      ([fields]) =>
        fields.status === 1 &&
        fields["snapshot.items.imageSnapshot.key"] === 1
    )
  );
});
