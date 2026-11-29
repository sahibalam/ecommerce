const mongoose = require("mongoose");

const schema = new mongoose.Schema({
  checkoutReservationId: {
    type: mongoose.Schema.Types.ObjectId,
    required: true,
    immutable: true
  },

  customerId: {
    type: mongoose.Schema.Types.ObjectId,
    default: null,
    immutable: true
  },

  tokenHash: {
    type: String,
    required: true,
    immutable: true,
    select: false
  },

  receipt: {
    type: String,
    required: true,
    immutable: true
  },

  amount: {
    type: Number,
    required: true,
    min: 100,
    validate: Number.isSafeInteger,
    immutable: true
  },

  currency: {
    type: String,
    enum: ["INR"],
    default: "INR",
    immutable: true
  },

  provider: {
    type: String,
    enum: ["razorpay"],
    default: "razorpay",
    immutable: true
  },

  mode: {
    type: String,
    enum: ["test"],
    default: "test",
    immutable: true
  },

  status: {
    type: String,
    enum: [
      "creating",
      "created",
      "creation_uncertain",
      "authorized",
      "captured",
      "confirmed",
      "reconciliation_required",
      "cancelled",
      "expired_unpaid",
      "late_capture_review",
      "refunded"
    ],
    default: "creating"
  },

  razorpayOrderId: {
    type: String,
    default: undefined
  },

  razorpayPaymentId: {
    type: String,
    default: undefined
  },

  reconciliationCheckedAt: {
    type: Date,
    default: null
  },

  reconciliationReason: {
    type: String,
    default: null
  },

  signatureVerified: {
    type: Boolean,
    default: false
  },

  verifiedAt: {
    type: Date,
    default: null
  },

  reservationExpiresAt: {
    type: Date,
    required: true,
    immutable: true
  }
}, {
  collection: "payment_attempts",
  timestamps: true,
  optimisticConcurrency: true
});

schema.index(
  { checkoutReservationId: 1 },
  { unique: true }
);

schema.index(
  { tokenHash: 1 },
  { unique: true }
);

schema.index(
  { receipt: 1 },
  { unique: true }
);

schema.index(
  { razorpayOrderId: 1 },
  { unique: true, sparse: true }
);

schema.index(
  { razorpayPaymentId: 1 },
  { unique: true, sparse: true }
);

schema.index({ status: 1, updatedAt: 1 });

module.exports = mongoose.model(
  "PaymentAttempt",
  schema
);
