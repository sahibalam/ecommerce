const mongoose = require("mongoose");

const { Schema } = mongoose;

const schema = new Schema({
  productId: {
    type: Schema.Types.ObjectId,
    ref: "Product",
    required: true,
    immutable: true
  },

  variantId: {
    type: Schema.Types.ObjectId,
    ref: "ProductVariant",
    default: null,
    immutable: true
  },

  reservationKey: {
    type: String,
    required: true,
    trim: true,
    maxlength: 150,
    immutable: true
  },

  quantity: {
    type: Number,
    required: true,
    min: 1,
    max: 100000000,
    immutable: true,
    validate: Number.isSafeInteger
  },

  status: {
    type: String,
    enum: [
      "active",
      "released",
      "consumed",
      "expired"
    ],
    default: "active"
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
  collection: "inventory_reservations",
  timestamps: true,
  optimisticConcurrency: true
});

schema.pre("validate", function () {
  if (
    (this.status === "active" && this.finalizedAt) ||
    (this.status !== "active" && !this.finalizedAt)
  ) {
    this.invalidate(
      "finalizedAt",
      "Invalid reservation finalization state"
    );
  }
});

schema.index(
  { reservationKey: 1 },
  { unique: true }
);

schema.index({
  status: 1,
  expiresAt: 1
});

schema.index({
  productId: 1,
  variantId: 1,
  status: 1
});

// No TTL deletion: stock must be released
// transactionally before reservation finalization.

module.exports =
  mongoose.models.InventoryReservation ||
  mongoose.model("InventoryReservation", schema);
