const assert = require("node:assert/strict");
const env = require("../src/config/env");
const db = require("../src/config/database");

const Payment = require("../src/models/PaymentAttempt");
const Hold = require("../src/models/CheckoutReservation");
const Event = require("../src/models/PaymentWebhookEvent");

async function main() {
  assert.equal(env.NODE_ENV, "development");
  assert.equal(
    env.MONGODB_DB_NAME,
    "beauty_ecommerce_dev"
  );

  await db.connectDatabase();

  const report = {
    totalPaymentAttempts:
      await Payment.countDocuments(),

    unresolvedPayments:
      await Payment.countDocuments({
        status: {
          $in: [
            "creating",
            "creation_uncertain",
            "authorized",
            "captured",
            "reconciliation_required"
          ]
        }
      }),

    expiredPaymentAttempts:
      await Payment.countDocuments({
        status: {
          $nin: [
            "confirmed",
            "cancelled",
            "refunded"
          ]
        },
        reservationExpiresAt: {
          $lte: new Date()
        }
      }),

    expiredReservedCheckouts:
      await Hold.countDocuments({
        status: "reserved",
        expiresAt: { $lte: new Date() }
      }),

    pendingWebhooks:
      await Event.countDocuments({
        status: "pending"
      }),

    unresolvedWebhooks:
      await Event.countDocuments({
        status: "reconciliation_required"
      })
  };

  console.log(JSON.stringify(report,null,2));

  console.log("PASS: Read-only reconciliation inspection");
}

main().catch(error => {
  console.error(error.name);
  process.exitCode = 1;
}).finally(db.disconnectDatabase);
