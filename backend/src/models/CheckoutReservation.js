const mongoose = require("mongoose");

const schema = new mongoose.Schema({
  checkoutId: {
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
    select: false,
    immutable: true
  },
  snapshot: {
    type: mongoose.Schema.Types.Mixed,
    required: true,
    immutable: true
  },
  reservationKeys: {
    type: [String],
    default: [],
    immutable: true
  },
  status: {
    type: String,
    enum: ["reserved", "released", "expired", "consumed"],
    default: "reserved"
  },
  expiresAt: {
    type: Date,
    required: true,
    immutable: true
  },
  finalizedAt: {
    type: Date,
    default: null
  }
}, {
  collection: "checkout_reservations",
  timestamps: true,
  optimisticConcurrency: true
});

schema.index({ checkoutId: 1 }, { unique: true });
schema.index({ tokenHash: 1 }, { unique: true });
schema.index({ status: 1, expiresAt: 1 });

schema.index({
  status: 1,
  "snapshot.items.imageSnapshot.key": 1
});

module.exports = mongoose.model(
  "CheckoutReservation",
  schema
);
