const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const mongoose = require("mongoose");

const env = require("../src/config/env");
const db = require("../src/config/database");

const Product = require("../src/models/Product");
const Reservation = require("../src/models/InventoryReservation");
const Hold = require("../src/models/CheckoutReservation");
const Checkout = require("../src/models/CheckoutSession");
const Shipping = require("../src/models/ShippingSettings");

const {
  reserveBatch,
  finalizeBatch
} = require("../src/services/inventoryReservationService");

const {
  createCheckout
} = require("../src/services/checkoutService");

const {
  reserveCheckout,
  finalizeCheckout
} = require("../src/services/checkoutReservationService");

const prefix = "test:" + randomUUID();
const tokens = [];
const keys = [];

let product;
let initialStock;
let initialReserved;
let shippingBefore;
let passed = 0;

function pass(message) {
  console.log("PASS " + (++passed) + ": " + message);
}

async function stock() {
  const current = await Product.findById(product._id).lean();

  return {
    physical: current.stockQuantity,
    reserved: current.reservedQuantity
  };
}

function item(quantity, suffix) {
  const reservationKey = prefix + ":" + suffix;

  keys.push(reservationKey);

  return {
    productId: String(product._id),
    variantId: null,
    quantity,
    reservationKey
  };
}

async function makeCheckout(quantity) {
  const checkout = await createCheckout(null, {
    email: "reservation-test@example.invalid",
    items: [{
      productId: String(product._id),
      variantId: null,
      quantity
    }],
    address: {
      label: "Home",
      recipientName: "Reservation Test",
      phoneNumber: "+919876543210",
      alternatePhoneNumber: "",
      addressLine1: "Test Building",
      addressLine2: "Test Street",
      landmark: "",
      city: "Kolkata",
      state: "West Bengal",
      pincode: "700001",
      country: "India",
      isDefault: false
    }
  });

  tokens.push(checkout.token);

  return checkout;
}

async function main() {
  assert.equal(env.NODE_ENV, "development");
  assert.equal(env.MONGODB_DB_NAME, "beauty_ecommerce_dev");

  assert.equal(
    new URL(env.MONGODB_URI).username,
    "beauty_ecommerce_dev_user"
  );

  await db.connectDatabase();

  assert.equal(
    mongoose.connection.name,
    "beauty_ecommerce_dev"
  );

  shippingBefore = await Shipping.findById("store").lean();

  product = await Product.findOne({
    sku: "TEST-SERUM-001",
    status: "published",
    productType: "simple",
    trackInventory: true
  }).lean();

  assert.ok(product, "Test product unavailable");

  initialStock = product.stockQuantity;
  initialReserved = product.reservedQuantity;

  const available = initialStock - initialReserved;

  assert.ok(available >= 10);

  pass("Development database and inventory verified");

  const checkout = await makeCheckout(3);

  const first = await reserveCheckout(null, checkout.token);

  assert.equal(first.status, "reserved");

  assert.deepEqual(await stock(), {
    physical: initialStock,
    reserved: initialReserved + 3
  });

  pass("Checkout reserves stock without physical deduction");

  const repeated = await reserveCheckout(null, checkout.token);

  assert.equal(repeated.id, first.id);
  assert.equal((await stock()).reserved, initialReserved + 3);

  pass("Duplicate checkout request is idempotent");

  const concurrent = await Promise.all(
    Array.from({ length: 5 }, () =>
      reserveCheckout(null, checkout.token)
    )
  );

  assert.ok(concurrent.every(result => result.id === first.id));

  assert.equal((await stock()).reserved, initialReserved + 3);

  pass("Concurrent duplicate requests reserve stock only once");

  await assert.rejects(
    reserveCheckout(
      new mongoose.Types.ObjectId().toString(),
      checkout.token
    )
  );

  pass("Checkout ownership protection");

  await assert.rejects(
    finalizeCheckout(null, checkout.token, "expire"),
    error => error.code === "RESERVATION_NOT_EXPIRED"
  );

  pass("Premature expiry rejected");

  await finalizeCheckout(null, checkout.token, "release");

  assert.deepEqual(await stock(), {
    physical: initialStock,
    reserved: initialReserved
  });

  pass("Checkout release restores availability");

  await finalizeCheckout(null, checkout.token, "release");

  assert.equal((await stock()).reserved, initialReserved);

  pass("Duplicate release is idempotent");

  await assert.rejects(
    reserveCheckout(null, checkout.token)
  );

  pass("Finalized checkout cannot reserve again");

  const a = item(2, "rollback-a");
  const b = item(available + 1, "rollback-b");

  await assert.rejects(reserveBatch([a, b]));

  assert.equal(
    await Reservation.countDocuments({
      reservationKey: {
        $in: [a.reservationKey, b.reservationKey]
      }
    }),
    0
  );

  assert.deepEqual(await stock(), {
    physical: initialStock,
    reserved: initialReserved
  });

  pass("Failed batch rolls back all stock changes");

  const c = item(available, "concurrent-a");
  const d = item(available, "concurrent-b");

  const results = await Promise.allSettled([
    reserveBatch([c]),
    reserveBatch([d])
  ]);

  assert.equal(
    results.filter(result => result.status === "fulfilled").length,
    1
  );

  assert.equal(
    results.filter(result => result.status === "rejected").length,
    1
  );

  assert.equal((await stock()).reserved, initialStock);

  pass("Concurrent reservations cannot oversell");

  const active = await Reservation.find({
    reservationKey: {
      $in: [c.reservationKey, d.reservationKey]
    },
    status: "active"
  }).lean();

  assert.equal(active.length, 1);

  await finalizeBatch(
    active.map(record => ({
      reservationKey: record.reservationKey
    })),
    "release"
  );

  pass("Concurrent test reservations released");

  const expiring = await makeCheckout(2);

  const expiryHold = await reserveCheckout(null, expiring.token);

  const past = new Date(Date.now() - 60000);

  await Hold.collection.updateOne(
    { _id: new mongoose.Types.ObjectId(expiryHold.id) },
    { $set: { expiresAt: past } }
  );

  const expired = await finalizeCheckout(
    null,
    expiring.token,
    "expire"
  );

  assert.equal(expired.status, "expired");

  assert.deepEqual(await stock(), {
    physical: initialStock,
    reserved: initialReserved
  });

  pass("Expired checkout releases grouped reservations");

  const shippingAfter = await Shipping.findById("store").lean();

  for (const field of [
    "enabled",
    "standardCharge",
    "freeShippingEnabled",
    "freeShippingThreshold",
    "revision"
  ]) {
    assert.equal(shippingAfter[field], shippingBefore[field]);
  }

  pass("Admin shipping policy preserved");

  console.log("Live reservation tests passed:", passed);
}

async function cleanup() {
  const { createHash } = require("node:crypto");

  for (const token of tokens) {
    const tokenHash = createHash("sha256")
      .update(token).digest("hex");

    const hold = await Hold.findOne({ tokenHash });

    if (hold?.status === "reserved") {
      await finalizeCheckout(null, token, "release");
    }

    await Checkout.deleteOne({ tokenHash });
  }

  const active = await Reservation.find({
    reservationKey: { $in: keys },
    status: "active"
  }).lean();

  if (active.length) {
    await finalizeBatch(
      active.map(record => ({
        reservationKey: record.reservationKey
      })),
      "release"
    );
  }

  if (product) {
    assert.deepEqual(await stock(), {
      physical: initialStock,
      reserved: initialReserved
    });

    console.log("CLEANUP PASS: Original inventory preserved");
  }

  console.log("CLEANUP PASS: No active test reservations");
}

(async () => {
  try {
    await main();
  } catch (error) {
    console.error("TEST FAILED:", error.message);
    process.exitCode = 1;
  } finally {
    try {
      if (mongoose.connection.readyState === 1) {
        await cleanup();
      }
    } catch (error) {
      console.error("CLEANUP FAILED:", error.message);
      process.exitCode = 1;
    } finally {
      await db.disconnectDatabase();
    }
  }
})();
