const { copyOrderUpdatePermission } = require("./botclapOrderUpdatePermission");
const { createHash } = require("node:crypto");

const Checkout = require("../models/CheckoutSession");
const Hold = require("../models/CheckoutReservation");
const Cart = require("../models/CustomerCart");
const Product = require("../models/Product");
const Shipping = require("../models/ShippingSettings");
const Reservation = require("../models/InventoryReservation");

const CatalogError = require("../utils/catalogError");

const {
  withCatalogTransaction
} = require("./catalogTransaction");

const {
  reserveBatch,
  finalizeBatch
} = require("./inventoryReservationService");

const { quoteCart } = require("./cartPricingService");
const { fingerprint } = require("./checkoutService");
const { calculateShipping } = require("./shippingCalculation");
const {
  getReservationDuration
} = require("../validators/reservationValidation");

function fail(status, code, message) {
  throw new CatalogError(status, code, message);
}

function hash(token) {
  if (
    typeof token !== "string" ||
    !/^[a-f0-9]{64}$/.test(token)
  ) {
    fail(400, "INVALID_CHECKOUT_TOKEN", "Invalid checkout token");
  }

  return createHash("sha256").update(token).digest("hex");
}

function normalize(items) {
  return items.map(item => ({
    productId: String(item.productId),
    variantId: item.variantId ? String(item.variantId) : null,
    quantity: item.quantity
  }));
}

function present(hold) {
  return {
    id: String(hold._id),
    status: hold.status,
    expiresAt: hold.expiresAt.toISOString(),
    subtotal: hold.snapshot.subtotal,
    shippingCharge: hold.snapshot.shippingCharge,
    totalPayable: hold.snapshot.totalPayable,
    currency: hold.snapshot.currency
  };
}

async function reserveCheckout(customerId, token) {
  const tokenHash = hash(token);

  return withCatalogTransaction(async session => {
    const existing = await Hold.findOne({
      customerId,
      tokenHash
    }).session(session);

    if (existing) {
      if (
        existing.status !== "reserved" ||
        existing.expiresAt.getTime() <= Date.now()
      ) {
        fail(409, "CHECKOUT_RESERVATION_INACTIVE",
          "Start a new checkout");
      }

      const count = await Reservation.countDocuments({
        reservationKey: { $in: existing.reservationKeys },
        status: "active",
        expiresAt: { $gt: new Date() }
      }).session(session);

      if (count !== existing.reservationKeys.length) {
        fail(409, "CHECKOUT_RESERVATION_INACTIVE",
          "Start a new checkout");
      }

      return present(existing);
    }

    const checkout = await Checkout.findOne({
      customerId,
      tokenHash,
      status: "review",
      expiresAt: { $gt: new Date() }
    }).session(session).lean();

    if (!checkout) {
      fail(404, "CHECKOUT_SESSION_UNAVAILABLE",
        "Checkout expired or unavailable");
    }

    let items = normalize(checkout.items);
    let revision = null;

    if (customerId) {
      const saved = await Cart.findOne({
        customerId
      }).session(session).lean();

      if (!saved || saved.revision !== checkout.cartRevision) {
        fail(409, "CHECKOUT_CART_CHANGED", "Your bag changed");
      }

      // Write fence: concurrent cart edits cause a transaction conflict.
      const fence = await Cart.collection.updateOne(
        { _id: saved._id, revision: saved.revision },
        { $inc: { reservationFence: 1 } },
        { session }
      );

      if (fence.matchedCount !== 1) {
        fail(409, "CHECKOUT_CART_CHANGED", "Your bag changed");
      }

      items = normalize(saved.items);
      revision = saved.revision;
    }

    const cart = await quoteCart(items, session);
    cart.revision = revision;

    if (!cart.canCheckout || !cart.items.length) {
      fail(409, "CHECKOUT_CART_UNAVAILABLE",
        "Review your shopping bag");
    }

    const settings = await Shipping.findById("store")
      .session(session).lean();

    if (!settings) {
      fail(503, "SHIPPING_NOT_CONFIGURED",
        "Shipping is unavailable");
    }

    // Write fence without changing the admin policy revision.
    const shippingFence = await Shipping.collection.updateOne(
      { _id: "store", revision: settings.revision },
      { $inc: { reservationFence: 1 } },
      { session }
    );

    if (shippingFence.matchedCount !== 1) {
      fail(409, "CHECKOUT_CHANGED", "Delivery policy changed");
    }

    const totals = calculateShipping(cart.subtotal, settings);

    if (
      fingerprint(cart, settings.revision) !== checkout.fingerprint ||
      totals.totalPayable !== checkout.totalPayable
    ) {
      fail(409, "CHECKOUT_CHANGED",
        "Prices or delivery policy changed");
    }

    const hold = new Hold({
      checkoutId: checkout._id,
      customerId,
      tokenHash,
      snapshot: {
        email: checkout.email,
        deliveryAddress: checkout.deliveryAddress,

        whatsappOrderUpdates: copyOrderUpdatePermission(checkout.whatsappOrderUpdates),
        communicationConsent: {
          crmConsent:
            checkout.communicationConsent?.crmConsent === true,
          marketingConsent:
            checkout.communicationConsent?.crmConsent === true &&
            checkout.communicationConsent?.marketingConsent === true,
          recordedAt:
            checkout.communicationConsent?.recordedAt || null,
          policyVersion:
            checkout.communicationConsent?.policyVersion || ""
        },
        items: cart.items.map(({ image, ...item }) => item),
        cartRevision: revision,
        shippingRevision: settings.revision,
        ...totals,
        currency: "INR"
      },
      expiresAt: new Date(
        Date.now() + getReservationDuration() * 1000
      )
    });

    const batch = [];

    for (const item of items) {
      const product = await Product.findById(item.productId)
        .session(session).lean();

      if (!product) {
        fail(409, "PRODUCT_UNAVAILABLE", "Product unavailable");
      }

      // Untracked products do not require physical stock reservation.
      if (product.trackInventory === false) continue;

      batch.push({
        ...item,
        reservationKey: "checkout:" + hold._id + ":" + batch.length
      });
    }

    hold.reservationKeys = batch.map(item => item.reservationKey);

    if (batch.length) {
      const results = await reserveBatch(batch, session);

      hold.expiresAt = new Date(Math.min(
        hold.expiresAt.getTime(),
        ...results.map(result =>
          new Date(result.reservation.expiresAt).getTime()
        )
      ));
    }

    await hold.save({ session });

    return present(hold);
  });
}

async function finalizeCheckout(customerId, token, action) {
  if (!["release", "expire"].includes(action)) {
    fail(400, "INVALID_ACTION", "Invalid reservation action");
  }

  return withCatalogTransaction(async session => {
    const hold = await Hold.findOne({
      customerId,
      tokenHash: hash(token)
    }).session(session);

    if (!hold) {
      fail(404, "RESERVATION_NOT_FOUND", "Reservation not found");
    }

    return finalizeHold(hold, action, session);
  });
}

async function finalizeHold(hold, action, session) {
  const payment = await require(
    "../models/PaymentAttempt"
  ).findOne({
    checkoutReservationId: hold._id,
    status: {
      $nin: ["cancelled", "refunded", "expired_unpaid"]
    }
  }).session(session).lean();

  if (payment) {
    fail(409, "PAYMENT_RECONCILIATION_REQUIRED",
      "Payment-linked inventory requires reconciliation");
  }

  const desired = action === "expire" ? "expired" : "released";

  if (hold.status === desired) return present(hold);

  if (hold.status !== "reserved") {
    fail(409, "RESERVATION_FINALIZED", "Reservation finalized");
  }

  if (
    action === "expire" &&
    hold.expiresAt.getTime() > Date.now()
  ) {
    fail(409, "RESERVATION_NOT_EXPIRED", "Reservation not expired");
  }

  const records = await Reservation.find({
    reservationKey: { $in: hold.reservationKeys }
  }).session(session);

  if (records.length !== hold.reservationKeys.length) {
    fail(409, "RESERVATION_INCONSISTENT",
      "Reservation requires reconciliation");
  }

  if (records.some(record => record.status === "consumed")) {
    fail(409, "RESERVATION_INCONSISTENT",
      "Reservation requires reconciliation");
  }

  const active = records.filter(record => record.status === "active");

  if (active.length) {
    await finalizeBatch(
      active.map(record => ({
        reservationKey: record.reservationKey
      })),
      "release",
      session
    );
  }

  hold.status = desired;
  hold.finalizedAt = new Date();

  await hold.save({ session });

  return present(hold);
}

async function expireDueCheckouts({ limit = 20, dryRun = true } = {}) {
  if (
    !Number.isSafeInteger(limit) ||
    limit < 1 || limit > 100 ||
    typeof dryRun !== "boolean"
  ) {
    fail(400, "INVALID_EXPIRY_OPTIONS", "Invalid expiry options");
  }

  const records = await Hold.find({
    status: "reserved",
    expiresAt: { $lte: new Date() }
  }).sort({ expiresAt: 1 }).limit(limit).select("_id").lean();

  let expired = 0;

  if (!dryRun) {
    for (const record of records) {
      await withCatalogTransaction(async session => {
        const hold = await Hold.findOne({
          _id: record._id,
          status: "reserved",
          expiresAt: { $lte: new Date() }
        }).session(session);

        if (hold) {
          await finalizeHold(hold, "expire", session);
        }
      });
      expired++;
    }
  }

  return { dryRun, candidates: records.length, expired };
}

module.exports = {
  reserveCheckout,
  finalizeCheckout,
  expireDueCheckouts,
  finalizeHold
};
