const mongoose = require("mongoose");

const schema = new mongoose.Schema({
  customerId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "Customer",
    default: null,
    immutable: true
  },

  tokenHash: {
    type: String,
    required: true,
    select: false,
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

  savedAddressId: {
    type: mongoose.Schema.Types.ObjectId,
    default: null
  },

  items: {
    type: [mongoose.Schema.Types.Mixed],
    required: true
  },

  cartRevision: {
    type: Number,
    default: null
  },

  shippingRevision: {
    type: Number,
    required: true
  },

  fingerprint: {
    type: String,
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

  status: {
    type: String,
    enum: ["review"],
    default: "review"
  },

  expiresAt: {
    type: Date,
    required: true
  }
}, {
  collection: "checkout_sessions",
  timestamps: true,
  versionKey: false
});

schema.index(
  { tokenHash: 1 },
  { unique: true }
);

schema.index(
  { expiresAt: 1 },
  { expireAfterSeconds: 0 }
);

schema.index({
  customerId: 1,
  createdAt: -1
});

module.exports = mongoose.model(
  "CheckoutSession",
  schema
);
