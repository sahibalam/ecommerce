const Payment = require("../models/PaymentAttempt");
const Order = require("../models/Order");
const CatalogError = require("../utils/catalogError");

const {
  hashToken
} = require("./paymentOrderService");

const {
  getRazorpayClient
} = require("./razorpayClient");

const {
  confirmCapturedPayment
} = require("./paymentVerificationService");

async function getPaymentStatus(customerId, token) {
  const payment = await Payment.findOne({
    customerId,
    tokenHash: hashToken(token)
  }).lean();

  if (!payment) {
    throw new CatalogError(
      404,
      "PAYMENT_NOT_FOUND",
      "Payment attempt unavailable"
    );
  }

  if (payment.status === "confirmed") {
    const order = await Order.findOne({
      paymentAttemptId: payment._id,
      customerId
    }).lean();

    if (!order) {
      throw new CatalogError(
        409,
        "ORDER_RECONCILIATION_REQUIRED",
        "Order requires reconciliation"
      );
    }

    return {
      status: "confirmed",
      order: {
        id: String(order._id),
        orderNumber: order.orderNumber,
        status: order.status,
        paymentStatus: order.paymentStatus,
        totalPayable: order.totalPayable,
        currency: order.currency
      }
    };
  }

  return {
    status: payment.status,
    amount: payment.amount,
    currency: payment.currency,
    expiresAt:
      payment.reservationExpiresAt.toISOString(),
    order: null,
    canRestart: payment.status === "expired_unpaid" ||
      payment.status === "cancelled" ||
      payment.status === "refunded"
  };
}

async function recoverPayment(customerId, token) {
  const payment = await Payment.findOne({
    customerId,
    tokenHash: hashToken(token)
  }).lean();

  if (!payment) {
    return {
      status: "not_started",
      canRestart: false,
      order: null
    };
  }

  if (payment.status === "confirmed") {
    return getPaymentStatus(customerId, token);
  }

  if (!payment.razorpayOrderId) {
    return getPaymentStatus(customerId, token);
  }

  const client = getRazorpayClient();

  const response = await client.orders.fetchPayments(
    payment.razorpayOrderId
  );

  const captured = response.items.filter(item =>
    item.status === "captured" &&
    item.order_id === payment.razorpayOrderId &&
    item.amount === payment.amount &&
    item.currency === payment.currency &&
    item.amount_refunded === 0
  );

  if (captured.length === 1) {
    await confirmCapturedPayment(
      payment,
      captured[0].id,
      false
    );
  }

  if (captured.length > 1) {
    throw new CatalogError(
      409,
      "PAYMENT_RECONCILIATION_REQUIRED",
      "Multiple payments require reconciliation"
    );
  }

  return getPaymentStatus(customerId, token);
}

module.exports = {
  getPaymentStatus,
  recoverPayment
};
