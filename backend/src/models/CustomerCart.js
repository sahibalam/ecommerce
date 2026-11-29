const mongoose = require("mongoose");

const itemSchema = new mongoose.Schema({
  productId: {
    type: mongoose.Schema.Types.ObjectId,
    required: true
  },
  variantId: {
    type: mongoose.Schema.Types.ObjectId,
    default: null
  },
  quantity: {
    type: Number,
    required: true,
    min: 1,
    max: 10,
    validate: Number.isInteger
  }
}, { _id: false });

const schema = new mongoose.Schema({
  customerId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "Customer",
    required: true,
    immutable: true
  },
  items: {
    type: [itemSchema],
    default: [],
    validate: items => items.length <= 50
  },
  mergeReceipts: {
    type: [{
      _id: false,
      mergeId: { type: String, required: true },
      fingerprint: { type: String, required: true }
    }],
    default: [],
    select: false
  },
  revision: {
    type: Number,
    default: 0,
    min: 0
  }
}, {
  collection: "customer_carts",
  timestamps: true,
  versionKey: false
});

schema.index(
  { customerId: 1 },
  { unique: true }
);

module.exports =
  mongoose.models.CustomerCart ||
  mongoose.model("CustomerCart", schema);
