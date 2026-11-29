const { createHash } = require("node:crypto");

const Payment = require("../models/PaymentAttempt");

const {
  withCatalogTransaction
} = require("./catalogTransaction");
const Hold = require("../models/CheckoutReservation");
const CatalogError = require("../utils/catalogError");

const {
  reserveCheckout
} = require("./checkoutReservationService");

const {
  getRazorpayClient
} = require("./razorpayClient");

const {
  getRazorpayConfig
} = require("../config/razorpay");

function fail(status, code, message) {
  throw new CatalogError(status, code, message);
}

function hashToken(token) {
  if (
    typeof token !== "string" ||
    !/^[a-f0-9]{64}$/.test(token)
  ) {
    fail(400, "INVALID_CHECKOUT_TOKEN",
      "Invalid checkout token");
  }

  return createHash("sha256")
    .update(token)
    .digest("hex");
}

function assertEnabled() {
  if (process.env.RAZORPAY_ENABLED !== "true") {
    fail(503, "PAYMENT_DISABLED",
      "Online payment is currently unavailable");
  }
}

function present(payment) {
  return {
    id: String(payment._id),
    status: payment.status,
    orderId: payment.razorpayOrderId || null,
    amount: payment.amount,
    currency: payment.currency,
    keyId: getRazorpayConfig().keyId,
    expiresAt:
      payment.reservationExpiresAt.toISOString(),
    mode: payment.mode
  };
}

async function existingResult(payment) {
  if (payment.status !== "created") {
    fail(409, "PAYMENT_RECONCILIATION_REQUIRED",
      "Payment request is being processed or requires verification");
  }

  if (
    payment.reservationExpiresAt.getTime() <= Date.now()
  ) {
    fail(409, "PAYMENT_RESERVATION_EXPIRED",
      "Payment session expired");
  }

  const hold = await Hold.findOne({
    _id: payment.checkoutReservationId,
    status: "reserved",
    expiresAt: { $gt: new Date() }
  }).lean();

  if (!hold) {
    fail(409, "PAYMENT_RESERVATION_UNAVAILABLE",
      "Inventory reservation unavailable");
  }

  const client = getRazorpayClient();

  const order = await client.orders.fetch(
    payment.razorpayOrderId
  );

  const response = await client.orders.fetchPayments(
    payment.razorpayOrderId
  );

  if (
    order.id !== payment.razorpayOrderId ||
    order.receipt !== payment.receipt ||
    order.amount !== payment.amount ||
    order.currency !== payment.currency ||
    order.amount_paid !== 0 ||
    !["created", "attempted"].includes(order.status) ||
    !Array.isArray(response.items) ||
    response.items.length >= 100 ||
    !Number.isSafeInteger(order.attempts) ||
    order.attempts !== response.items.length ||
    response.items.some(item =>
      !item ||
      item.order_id !== payment.razorpayOrderId ||
      item.amount !== payment.amount ||
      item.currency !== payment.currency ||
      item.status !== "failed"
    )
  ) {
    fail(
      409,
      "PAYMENT_RECONCILIATION_REQUIRED",
      "Check payment status before retrying"
    );
  }

  const latest = await Payment.findOne({
    _id: payment._id,
    status: "created",
    razorpayOrderId: payment.razorpayOrderId,
    reservationExpiresAt: {
      $gt: new Date(Date.now() + 60000)
    }
  });

  if (!latest) {
    fail(
      409,
      "PAYMENT_RECONCILIATION_REQUIRED",
      "Payment state changed"
    );
  }

  return present(latest);
}

async function createPaymentOrder(customerId, token) {
  assertEnabled();

  const tokenHash = hashToken(token);

  // Validate credentials before reserving inventory.
  const client = getRazorpayClient();

  const existing = await Payment.findOne({
    customerId,
    tokenHash
  });

  if (existing) {
    return existingResult(existing);
  }

  const reservation = await reserveCheckout(
    customerId,
    token
  );

  if (
    reservation.status !== "reserved" ||
    !Number.isSafeInteger(reservation.totalPayable) ||
    reservation.totalPayable < 100 ||
    reservation.currency !== "INR"
  ) {
    fail(409, "INVALID_PAYMENT_RESERVATION",
      "Payment reservation unavailable");
  }

  const expiresAt = new Date(reservation.expiresAt);

  if (expiresAt.getTime() <= Date.now() + 60000) {
    fail(409, "PAYMENT_RESERVATION_EXPIRED",
      "Start a new checkout");
  }

  let payment;

  try {
    payment = await withCatalogTransaction(async session => {
      const hold = await Hold.findOne({
        _id: reservation.id,
        customerId,
        tokenHash,
        status: "reserved",
        expiresAt: {
          $gt: new Date(Date.now() + 60000)
        }
      }).session(session);

      if (!hold) {
        fail(409, "PAYMENT_RESERVATION_EXPIRED",
          "Start a new checkout");
      }

      const record = new Payment({
      checkoutReservationId: reservation.id,
      customerId,
      tokenHash,
      receipt: "beauty_" + reservation.id,
      amount: reservation.totalPayable,
      currency: "INR",
      reservationExpiresAt: expiresAt
      });

      await record.save({ session });

      return record;
    });
  } catch (error) {
    if (error.code !== 11000) throw error;

    const concurrent = await Payment.findOne({
      customerId,
      tokenHash
    });

    if (!concurrent) throw error;

    return existingResult(concurrent);
  }

  try {
    const order = await client.orders.create({
      amount: payment.amount,
      currency: payment.currency,
      receipt: payment.receipt,
      partial_payment: false,
      notes: {
        paymentAttemptId: String(payment._id),
        checkoutReservationId: reservation.id
      }
    });

    if (
      typeof order.id !== "string" ||
      !/^order_[a-zA-Z0-9]+$/.test(order.id) ||
      order.amount !== payment.amount ||
      order.currency !== payment.currency ||
      order.receipt !== payment.receipt
    ) {
      throw new Error("Unexpected provider order response");
    }

    const updated = await Payment.findOneAndUpdate(
      {
        _id: payment._id,
        status: "creating"
      },
      {
        $set: {
          razorpayOrderId: order.id,
          status: "created"
        }
      },
      {
        returnDocument: "after",
        runValidators: true
      }
    );

    if (!updated) {
      throw new Error("Payment state changed");
    }

    return existingResult(updated);

  } catch (error) {
    // A timeout does not prove that Razorpay failed
    // to create an order. Never blindly retry creation.
    await Payment.updateOne(
      {
        _id: payment._id,
        status: "creating"
      },
      {
        $set: {
          status: "creation_uncertain"
        }
      }
    );

    console.error(
      "Payment order requires reconciliation:",
      String(payment._id)
    );

    fail(503, "PAYMENT_CREATION_UNCERTAIN",
      "Payment initiation could not be confirmed");
  }
}

module.exports = {
  createPaymentOrder,
  hashToken
};
