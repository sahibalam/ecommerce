const { copyOrderUpdatePermission } = require("./botclapOrderUpdatePermission");
const Payment = require("../models/PaymentAttempt");
const Hold = require("../models/CheckoutReservation");
const Reservation = require("../models/InventoryReservation");
const Order = require("../models/Order");

const crmHooks = require("./botclapCustomerBusinessHooks");
const Cart = require("../models/CustomerCart");
const CatalogError = require("../utils/catalogError");

const {
  hashToken
} = require("./paymentOrderService");

const {
  getRazorpayConfig
} = require("../config/razorpay");

const {
  getRazorpayClient
} = require("./razorpayClient");

const {
  verifyPaymentSignature
} = require("./paymentSignature");

const {
  withCatalogTransaction
} = require("./catalogTransaction");

const {
  finalizeBatch
} = require("./inventoryReservationService");

function fail(status, code, message) {
  throw new CatalogError(status, code, message);
}

function present(order) {
  return {
    id: String(order._id),
    orderNumber: order.orderNumber,
    status: order.status,
    paymentStatus: order.paymentStatus,
    totalPayable: order.totalPayable,
    currency: order.currency,
    confirmedAt: order.confirmedAt.toISOString()
  };
}

async function verifyPayment(customerId, input) {
  const payment = await Payment.findOne({
    customerId,
    tokenHash: hashToken(input.token)
  }).lean();

  if (!payment || !payment.razorpayOrderId) {
    fail(404, "PAYMENT_NOT_FOUND",
      "Payment attempt unavailable");
  }

  if (
    payment.razorpayOrderId !== input.razorpay_order_id
  ) {
    fail(400, "PAYMENT_ORDER_MISMATCH",
      "Invalid payment order");
  }

  const valid = verifyPaymentSignature(
    payment.razorpayOrderId,
    input.razorpay_payment_id,
    input.razorpay_signature,
    getRazorpayConfig().keySecret
  );

  if (!valid) {
    fail(400, "INVALID_PAYMENT_SIGNATURE",
      "Payment verification failed");
  }

  return confirmCapturedPayment(
    payment,
    input.razorpay_payment_id,
    true
  );
}

async function confirmCapturedPayment(
  payment,
  paymentId,
  signatureVerified = false
) {
  const client = getRazorpayClient();

  const captured = await client.payments.fetch(
    paymentId
  );

  if (
    captured.id !== paymentId ||
    captured.order_id !== payment.razorpayOrderId ||
    captured.amount !== payment.amount ||
    captured.currency !== payment.currency
  ) {
    fail(409, "PAYMENT_DETAILS_MISMATCH",
      "Payment requires reconciliation");
  }

  if (
    captured.status !== "captured" ||
    captured.captured !== true ||
    captured.amount_refunded !== 0
  ) {
    fail(409, "PAYMENT_NOT_CAPTURED",
      "Payment has not been fully captured");
  }

  const result = await withCatalogTransaction(
    async session => {
      const current = await Payment.findById(
        payment._id
      ).session(session);

      if (!current) {
        fail(404, "PAYMENT_NOT_FOUND",
          "Payment attempt unavailable");
      }

      if (current.status === "confirmed") {
        if (
          current.razorpayPaymentId !== captured.id
        ) {
          fail(409, "PAYMENT_ALREADY_CONFIRMED",
            "Another payment confirmed this order");
        }

        const existing = await Order.findOne({
          paymentAttemptId: current._id
        }).session(session);

        if (!existing) {
          fail(409, "ORDER_RECONCILIATION_REQUIRED",
            "Order requires reconciliation");
        }

        return {
          order: present(existing),
          notificationOrder: {
            _id: existing._id,
            confirmedAt: existing.confirmedAt,
            paymentStatus: existing.paymentStatus,
            status: existing.status,
            deliveryAddress: {
              phoneNumber: existing.deliveryAddress?.phoneNumber
            }
          },
          crmOrder: {
            _id: existing._id,
            confirmedAt: existing.confirmedAt,
            customerId: existing.customerId,
            paymentStatus: existing.paymentStatus,
            status: existing.status,
            communicationConsent: existing.communicationConsent
          }
        };
      }

      if (![
        "created",
        "authorized",
        "captured",
        "reconciliation_required",
        "expired_unpaid",
        "late_capture_review"
      ].includes(current.status)) {
        fail(409, "PAYMENT_STATE_INVALID",
          "Payment requires reconciliation");
      }

      if (
        current.razorpayPaymentId &&
        current.razorpayPaymentId !== captured.id
      ) {
        fail(409, "PAYMENT_ID_CONFLICT",
          "Payment requires reconciliation");
      }

      const hold = await Hold.findById(
        current.checkoutReservationId
      ).session(session);

      current.razorpayPaymentId = captured.id;
      current.signatureVerified =
        current.signatureVerified || signatureVerified;
      current.verifiedAt = new Date();

      const reconcile = async () => {
        current.status = "late_capture_review";
        current.reconciliationReason =
          "Captured payment requires inventory or refund review";
        current.reconciliationCheckedAt = new Date();
        await current.save({ session });

        return { reconciliationRequired: true };
      };

      if (
        !hold ||
        hold.status !== "reserved" ||
        hold.expiresAt.getTime() <= Date.now()
      ) {
        return reconcile();
      }

      const snapshot = hold.snapshot;

      if (
        snapshot.totalPayable !== current.amount ||
        snapshot.currency !== current.currency ||
        snapshot.subtotal + snapshot.shippingCharge !==
          current.amount
      ) {
        return reconcile();
      }

      const reservations = await Reservation.find({
        reservationKey: {
          $in: hold.reservationKeys
        }
      }).session(session);

      if (
        reservations.length !==
          hold.reservationKeys.length ||
        reservations.some(record =>
          record.status !== "active" ||
          record.expiresAt.getTime() <= Date.now()
        )
      ) {
        return reconcile();
      }

      if (reservations.length) {
        await finalizeBatch(
          reservations.map(record => ({
            reservationKey: record.reservationKey
          })),
          "consume",
          session
        );
      }

      const order = new Order({
        orderNumber: "BC-" +
          String(current._id).toUpperCase(),
        paymentAttemptId: current._id,
        checkoutReservationId: hold._id,
        customerId: current.customerId,
        email: snapshot.email,
        deliveryAddress: snapshot.deliveryAddress,

        whatsappOrderUpdates: copyOrderUpdatePermission(snapshot.whatsappOrderUpdates),
        communicationConsent: {
          crmConsent:
            snapshot.communicationConsent?.crmConsent === true,
          marketingConsent:
            snapshot.communicationConsent?.crmConsent === true &&
            snapshot.communicationConsent?.marketingConsent === true,
          recordedAt:
            snapshot.communicationConsent?.recordedAt || null,
          policyVersion:
            snapshot.communicationConsent?.policyVersion || ""
        },
        items: snapshot.items,
        subtotal: snapshot.subtotal,
        shippingCharge: snapshot.shippingCharge,
        totalPayable: snapshot.totalPayable,
        currency: snapshot.currency,
        paymentStatus: "paid",
        status: "confirmed",
        razorpayOrderId: current.razorpayOrderId,
        razorpayPaymentId: captured.id,
        confirmedAt: new Date()
      });

      await order.save({ session });

      // Clear only the exact registered cart revision purchased.
      // Preserve any cart modified after checkout.
      if (
        current.customerId &&
        Number.isSafeInteger(snapshot.cartRevision)
      ) {
        await Cart.updateOne(
          {
            customerId: current.customerId,
            revision: snapshot.cartRevision
          },
          {
            $set: { items: [] },
            $inc: { revision: 1 }
          },
          { session, runValidators: true }
        );
      }

      hold.status = "consumed";
      hold.finalizedAt = new Date();

      await hold.save({ session });

      current.status = "confirmed";

      await current.save({ session });

      return {
        order: present(order),
        notificationOrder: {
          _id: order._id,
          confirmedAt: order.confirmedAt,
          paymentStatus: order.paymentStatus,
          status: order.status,
          deliveryAddress: {
            phoneNumber: order.deliveryAddress?.phoneNumber
          }
        },
        crmOrder: {
          _id: order._id,
          confirmedAt: order.confirmedAt,
          customerId: order.customerId,
          paymentStatus: order.paymentStatus,
          status: order.status,
          communicationConsent: order.communicationConsent
        }
      };
    }
  );

  if (result.reconciliationRequired) {
    fail(409, "PAYMENT_RECONCILIATION_REQUIRED",
      "Payment received. Order requires reconciliation.");
  }

  // Execute only after successful transaction commit.
  await crmHooks.afterPayment(result.crmOrder);
  await require("./botclapOrderEventHooks").record(result.notificationOrder, ["order.confirmed", "payment.confirmed"]);

  return result.order;
}

module.exports = {
  verifyPayment,
  confirmCapturedPayment
};
