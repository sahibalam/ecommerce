const mongoose = require("mongoose");

const schema = new mongoose.Schema({
  eventId: {
    type: String,
    required: true,
    immutable: true
  },
  eventType: {
    type: String,
    required: true,
    immutable: true
  },
  payloadHash: {
    type: String,
    required: true,
    immutable: true
  },
  razorpayOrderId: {
    type: String,
    default: null
  },
  razorpayPaymentId: {
    type: String,
    default: null
  },
  status: {
    type: String,
    enum: [
      "pending",
      "processed",
      "ignored",
      "reconciliation_required"
    ],
    default: "pending"
  },
  processedAt: {
    type: Date,
    default: null
  }
}, {
  collection: "payment_webhook_events",
  timestamps: true
});

schema.index({ eventId: 1 }, { unique: true });
schema.index({ status: 1, createdAt: 1 });
schema.index({ razorpayOrderId: 1 });

module.exports = mongoose.model(
  "PaymentWebhookEvent",
  schema
);
