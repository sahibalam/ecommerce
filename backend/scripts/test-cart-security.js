const assert = require("node:assert/strict");
const mongoose = require("mongoose");
const { randomUUID } = require("node:crypto");

const env = require("../src/config/env");

const {
  connectDatabase,
  disconnectDatabase
} = require("../src/config/database");

const Cart = require("../src/models/CustomerCart");

const {
  getCart,
  updateCart,
  mergeGuestCart
} = require("../src/services/customerCartService");

const a = String(new mongoose.Types.ObjectId());
const b = String(new mongoose.Types.ObjectId());

const productId =
  String(new mongoose.Types.ObjectId());

const item = quantity => ({
  productId,
  variantId: null,
  quantity
});

async function main() {
  assert.equal(env.NODE_ENV, "development");
  assert.equal(env.MONGODB_DB_NAME, "beauty_ecommerce_dev");

  assert.equal(
    new URL(env.MONGODB_URI).username,
    "beauty_ecommerce_dev_user"
  );

  const connection = await connectDatabase();

  assert.equal(
    connection.name,
    "beauty_ecommerce_dev"
  );

  try {
    const initial = await getCart(a);

    await updateCart(a, {
      revision: initial.revision,
      items: [item(2)]
    });

    console.log("PASS: Initial registered cart");

    const input = {
      customerId: a,
      mergeId: randomUUID(),
      items: [item(3)]
    };

    const first = await mergeGuestCart(a, input);

    assert.equal(first.itemCount, 5);

    console.log("PASS: Guest merge 2 + 3 = 5");

    const replay = await mergeGuestCart(a, input);

    assert.equal(replay.itemCount, 5);
    assert.equal(replay.revision, first.revision);

    console.log("PASS: Network retry does not duplicate items");

    await assert.rejects(
      mergeGuestCart(a, {
        ...input,
        items: [item(4)]
      }),
      error => error.code === "CART_MERGE_ID_CONFLICT"
    );

    console.log("PASS: Changed payload rejected");

    await assert.rejects(
      mergeGuestCart(b, input),
      error => error.code === "CART_OWNER_MISMATCH"
    );

    assert.equal((await getCart(b)).itemCount, 0);

    console.log("PASS: Cross-customer merge rejected");

    const concurrent = {
      customerId: a,
      mergeId: randomUUID(),
      items: [item(1)]
    };

    await Promise.all(
      Array.from({ length: 5 }, () =>
        mergeGuestCart(a, concurrent)
      )
    );

    const after = await getCart(a);

    assert.equal(after.itemCount, 6);

    console.log("PASS: Five concurrent retries applied once");

    const updates = await Promise.allSettled([
      updateCart(a, {
        revision: after.revision,
        items: [item(7)]
      }),
      updateCart(a, {
        revision: after.revision,
        items: [item(8)]
      })
    ]);

    assert.equal(
      updates.filter(x => x.status === "fulfilled").length,
      1
    );

    const rejected = updates.find(
      x => x.status === "rejected"
    );

    assert.equal(
      rejected.reason.code,
      "CART_VERSION_CONFLICT"
    );

    console.log("PASS: Concurrent cart revision protection");

    const current = await getCart(a);
    const oldReplay = await mergeGuestCart(a, input);

    assert.equal(oldReplay.revision, current.revision);
    assert.equal(oldReplay.itemCount, current.itemCount);

    console.log("PASS: Old replay preserves subsequent changes");

    assert.equal((await getCart(b)).itemCount, 0);

    assert.equal(
      Object.hasOwn(current, "mergeReceipts"),
      false
    );

    console.log("PASS: Internal merge receipts not exposed");

    console.log("LIVE CART SECURITY TESTS PASSED");
  } finally {
    await Cart.deleteMany({
      customerId: { $in: [a, b] }
    });

    console.log("PASS: Temporary test carts removed");
  }
}

main()
  .finally(disconnectDatabase)
  .catch(error => {
    console.error("FAILED:", error.name, error.code || "");
    process.exitCode = 1;
  });
