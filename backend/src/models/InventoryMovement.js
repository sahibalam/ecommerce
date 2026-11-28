const mongoose = require("mongoose");

const { Schema } = mongoose;

function quantity() {
  return {
    type: Number,
    required: true,
    min: 0,
    max: 100000000,
    immutable: true,
    validate: Number.isSafeInteger
  };
}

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

  sku: {
    type: String,
    required: true,
    trim: true,
    uppercase: true,
    maxlength: 80,
    immutable: true
  },

  type: {
    type: String,
    required: true,
    immutable: true,
    enum: [
      "opening",
      "restock",
      "adjustment",
      "damage",
      "expiry",
      "return",
      "reserve",
      "release",
      "sale"
    ]
  },

  stockBefore: quantity(),
  stockAfter: quantity(),
  reservedBefore: quantity(),
  reservedAfter: quantity(),

  reason: {
    type: String,
    required: true,
    trim: true,
    maxlength: 500,
    immutable: true
  },

  operationId: {
    type: String,
    required: true,
    trim: true,
    maxlength: 120,
    immutable: true
  },

  adminId: {
    type: Schema.Types.ObjectId,
    ref: "Admin",
    default: null,
    immutable: true
  }

}, {
  collection: "inventory_movements",
  timestamps: {
    createdAt: true,
    updatedAt: false
  }
});

schema.pre("validate", function () {
  const stockDelta = this.stockAfter - this.stockBefore;
  const reservedDelta =
    this.reservedAfter - this.reservedBefore;

  if (
    this.reservedBefore > this.stockBefore ||
    this.reservedAfter > this.stockAfter
  ) {
    this.invalidate(
      "reservedAfter",
      "Reserved stock exceeds physical stock"
    );
  }

  const valid = {
    opening:
      this.stockBefore === 0 &&
      this.reservedBefore === 0 &&
      stockDelta > 0 && reservedDelta === 0,

    restock:
      stockDelta > 0 && reservedDelta === 0,

    adjustment:
      stockDelta !== 0 && reservedDelta === 0,

    damage:
      stockDelta < 0 && reservedDelta === 0,

    expiry:
      stockDelta < 0 && reservedDelta === 0,

    return:
      stockDelta > 0 && reservedDelta === 0,

    reserve:
      stockDelta === 0 && reservedDelta > 0,

    release:
      stockDelta === 0 && reservedDelta < 0,

    sale:
      stockDelta < 0 &&
      reservedDelta === stockDelta
  };

  if (!valid[this.type]) {
    this.invalidate(
      "type",
      "Invalid stock movement transition"
    );
  }
});

schema.index({ operationId: 1 }, { unique: true });

schema.index({
  productId: 1,
  createdAt: -1
});

schema.index({
  variantId: 1,
  createdAt: -1
});

module.exports =
  mongoose.models.InventoryMovement ||
  mongoose.model("InventoryMovement", schema);
