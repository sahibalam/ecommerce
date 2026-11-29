const Payment = require("../models/PaymentAttempt");
const Hold = require("../models/CheckoutReservation");

const {
  getRazorpayClient
} = require("./razorpayClient");

const {
  confirmCapturedPayment
} = require("./paymentVerificationService");

const {
  withCatalogTransaction
} = require("./catalogTransaction");

const {
  finalizeHold
} = require("./checkoutReservationService");

function classifyPayments(items, attempt) {
  if (!Array.isArray(items)) {
    return "uncertain";
  }

  for (const item of items) {
    if (
      !item ||
      item.order_id !== attempt.razorpayOrderId ||
      item.currency !== attempt.currency ||
      item.amount !== attempt.amount
    ) {
      return "uncertain";
    }
  }

  const captured = items.filter(item =>
    item.status === "captured" &&
    item.captured === true &&
    item.amount_refunded === 0
  );

  if (captured.length === 1) {
    return "captured";
  }

  if (captured.length > 1) {
    return "uncertain";
  }

  if (items.some(item =>
    item.status !== "failed"
  )) {
    return "uncertain";
  }

  return "unpaid";
}

async function releaseExpiredPayment(attempt) {
  return withCatalogTransaction(async session => {
    const current = await Payment.findOne({
      _id: attempt._id,
      status: "created",
      razorpayOrderId: attempt.razorpayOrderId,
      reservationExpiresAt: {
        $lte: new Date()
      }
    }).session(session);

    if (!current) return false;

    const hold = await Hold.findOne({
      _id: current.checkoutReservationId,
      status: "reserved",
      expiresAt: {
        $lte: new Date()
      }
    }).session(session);

    if (!hold) return false;

    current.status = "expired_unpaid";
    current.reconciliationCheckedAt = new Date();

    current.reconciliationReason =
      "No captured or authorized payment observed at expiry";

    await current.save({ session });

    await finalizeHold(
      hold,
      "expire",
      session
    );

    return true;
  });
}

async function reconcilePayments({
  limit = 50,
  dryRun = true
} = {}) {
  if (
    !Number.isSafeInteger(limit) ||
    limit < 1 ||
    limit > 100 ||
    typeof dryRun !== "boolean"
  ) {
    throw new Error("Invalid reconciliation options");
  }

  const candidates = await Payment.find({
    status: {
      $in: [
        "created",
        "creating",
        "creation_uncertain",
        "authorized",
        "captured",
        "expired_unpaid",
        "reconciliation_required",
        "late_capture_review"
      ]
    },
    reservationExpiresAt: {
      $lte: new Date()
    }
  })
    .sort({
      reconciliationCheckedAt: 1,
      _id: 1
    })
    .limit(limit)
    .lean();

  const result = {
    dryRun,
    candidates: candidates.length,
    released: 0,
    confirmed: 0,
    reviewRequired: 0,
    failed: 0
  };

  if (dryRun) return result;

  const client = getRazorpayClient();

  for (const attempt of candidates) {
    try {
      await Payment.updateOne(
        { _id: attempt._id },
        {
          $set: {
            reconciliationCheckedAt: new Date()
          }
        }
      );

      if (!attempt.razorpayOrderId) {
        result.reviewRequired++;
        continue;
      }

      const providerOrder =
        await client.orders.fetch(
          attempt.razorpayOrderId
        );

      if (
        providerOrder.id !==
          attempt.razorpayOrderId ||
        providerOrder.amount !== attempt.amount ||
        providerOrder.currency !== attempt.currency ||
        providerOrder.receipt !== attempt.receipt
      ) {
        result.reviewRequired++;
        continue;
      }

      const response =
        await client.orders.fetchPayments(attempt.razorpayOrderId);

      if (
        !Array.isArray(response.items) ||
        response.items.length >= 100
      ) {
        result.reviewRequired++;
        continue;
      }

      const classification = classifyPayments(
        response.items,
        attempt
      );

      if (classification === "captured") {
        const captured = response.items.find(
          item => item.status === "captured" &&
            item.captured === true &&
            item.amount_refunded === 0
        );

        await confirmCapturedPayment(
          attempt,
          captured.id,
          false
        );

        result.confirmed++;
        continue;
      }

      if (
        classification === "unpaid" &&
        providerOrder.amount_paid === 0 &&
        providerOrder.status !== "paid" &&
        attempt.status === "created"
      ) {
        if (await releaseExpiredPayment(attempt)) {
          result.released++;
        }

        continue;
      }

      if (
        classification !== "unpaid" ||
        attempt.status !== "expired_unpaid"
      ) {
        result.reviewRequired++;
      }

    } catch (error) {
      if (
        error.code ===
        "PAYMENT_RECONCILIATION_REQUIRED"
      ) {
        result.reviewRequired++;
      } else {
        console.error("PAYMENT RECONCILIATION FAILED", {
          paymentAttemptId: String(attempt._id),
          name: error.name,
          code: error.code,
          statusCode: error.statusCode,
          message: error.message || error.error?.description,
          stack: error.stack
        });

        result.failed++;
      }
    }
  }

  return result;
}

module.exports = {
  classifyPayments,
  reconcilePayments
};
