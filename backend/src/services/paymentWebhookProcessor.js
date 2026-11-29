const Event = require("../models/PaymentWebhookEvent");
const Payment = require("../models/PaymentAttempt");

const {
  getRazorpayClient
} = require("./razorpayClient");

const {
  confirmCapturedPayment
} = require("./paymentVerificationService");

async function processPendingEvents({
  limit = 20,
  dryRun = true
} = {}) {
  if (
    !Number.isSafeInteger(limit) ||
    limit < 1 ||
    limit > 100 ||
    typeof dryRun !== "boolean"
  ) {
    throw new Error("Invalid processing options");
  }

  const events = await Event.find({
    status: "pending"
  }).sort({
    createdAt: 1,
    _id: 1
  }).limit(limit).lean();

  const result = {
    dryRun,
    candidates: events.length,
    processed: 0,
    ignored: 0,
    reconciliationRequired: 0,
    failed: 0
  };

  if (dryRun) return result;

  for (const event of events) {
    try {
      let status = "reconciliation_required";

      if ([
        "payment.captured",
        "order.paid"
      ].includes(event.eventType)) {

        const client = getRazorpayClient();

        let paymentId = event.razorpayPaymentId;

        if (!paymentId && event.razorpayOrderId) {
          const response =
            await client.orders.fetchPayments(
              event.razorpayOrderId
            );

          const captured = response.items.filter(
            item => item.status === "captured"
          );

          if (captured.length === 1) {
            paymentId = captured[0].id;
          }
        }

        if (paymentId) {
          const providerPayment =
            await client.payments.fetch(paymentId);

          const payment = await Payment.findOne({
            razorpayOrderId: providerPayment.order_id
          }).lean();

          if (payment) {
            await confirmCapturedPayment(
              payment,
              paymentId,
              false
            );

            status = "processed";
          }
        }
      }

      if ([
        "payment.authorized",
        "payment.failed"
      ].includes(event.eventType)) {
        // A failed attempt does not prove that
        // the entire Razorpay order is unpaid.
        status = "ignored";
      }

      await Event.updateOne(
        {
          _id: event._id,
          status: "pending"
        },
        {
          $set: {
            status,
            processedAt: new Date()
          }
        }
      );

      if (status === "processed") {
        result.processed++;
      } else if (status === "ignored") {
        result.ignored++;
      } else {
        result.reconciliationRequired++;
      }

    } catch (error) {
      if (
        error.code ===
        "PAYMENT_RECONCILIATION_REQUIRED"
      ) {
        await Event.updateOne(
          {
            _id: event._id,
            status: "pending"
          },
          {
            $set: {
              status: "reconciliation_required",
              processedAt: new Date()
            }
          }
        );

        result.reconciliationRequired++;
      } else {
        result.failed++;
      }
    }
  }

  return result;
}

module.exports = { processPendingEvents };
