const mongoose = require("mongoose");

const schema = new mongoose.Schema({
  orderNumber: {
    type: String,
    required: true,
    immutable: true
  },
  paymentAttemptId: {
    type: mongoose.Schema.Types.ObjectId,
    required: true,
    immutable: true
  },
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
  email: {
    type: String,
    required: true
  },
  whatsappOrderUpdates: {
    allowed: { type: Boolean, default: false },
    recordedAt: { type: Date, default: null },
    policyVersion: { type: String, default: "" }
  },

  communicationConsent: {
    crmConsent: {
      type: Boolean,
      default: false
    },
    marketingConsent: {
      type: Boolean,
      default: false
    },
    recordedAt: {
      type: Date,
      default: null
    },
    policyVersion: {
      type: String,
      default: ""
    }
  },

  deliveryAddress: {
    type: mongoose.Schema.Types.Mixed,
    required: true
  },
  items: {
    type: [mongoose.Schema.Types.Mixed],
    required: true
  },
  subtotal: {
    type: Number,
    required: true,
    validate: Number.isSafeInteger
  },
  shippingCharge: {
    type: Number,
    required: true,
    validate: Number.isSafeInteger
  },
  totalPayable: {
    type: Number,
    required: true,
    validate: Number.isSafeInteger
  },
  currency: {
    type: String,
    enum: ["INR"],
    default: "INR"
  },
  paymentStatus: {
    type: String,
    enum: ["paid", "refunded"],
    default: "paid"
  },
  status: {
    type: String,
    enum: [
      "confirmed",
      "processing",
      "packed",
      "shipped",
      "delivered",
      "cancelled"
    ],
    default: "confirmed"
  },
  razorpayOrderId: {
    type: String,
    required: true,
    immutable: true
  },
  razorpayPaymentId: {
    type: String,
    required: true,
    immutable: true
  },

  shipment: {
    courier: { type: String, default: null, maxlength: 100 },
    awbNumber: { type: String, default: null, maxlength: 100 },
    trackingUrl: { type: String, default: null, maxlength: 500 },
    shippedAt: { type: Date, default: null },
    deliveredAt: { type: Date, default: null }
  },

  fulfillmentHistory: [{
    _id: false,
    from: { type: String, required: true },
    to: { type: String, required: true },
    adminId: {
      type: mongoose.Schema.Types.ObjectId,
      required: true
    },
    note: { type: String, maxlength: 500, default: "" },
    changedAt: { type: Date, required: true }
  }],

  confirmedAt: {
    type: Date,
    required: true
  }
}, {
  collection: "orders",
  timestamps: true,
  optimisticConcurrency: true
});

for (const field of [
  "orderNumber",
  "paymentAttemptId",
  "checkoutReservationId",
  "razorpayOrderId",
  "razorpayPaymentId"
]) {
  schema.index({ [field]: 1 }, { unique: true });
}

schema.index({ customerId: 1, createdAt: -1 });

schema.index(
  { "items.imageSnapshot.key": 1 },
  { sparse: true }
);
schema.index({ status: 1, createdAt: -1 });

module.exports = mongoose.model("Order", schema);
