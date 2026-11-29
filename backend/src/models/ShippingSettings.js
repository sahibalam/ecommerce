const mongoose = require("mongoose");

const schema = new mongoose.Schema({
  _id: {
    type: String,
    default: "store"
  },

  enabled: {
    type: Boolean,
    required: true,
    default: true
  },

  standardCharge: {
    type: Number,
    required: true,
    default: 4900,
    min: 0,
    max: 10000000,
    validate: Number.isSafeInteger
  },

  freeShippingEnabled: {
    type: Boolean,
    required: true,
    default: true
  },

  freeShippingThreshold: {
    type: Number,
    required: true,
    default: 99900,
    min: 1,
    max: 1000000000,
    validate: Number.isSafeInteger
  },

  country: {
    type: String,
    enum: ["India"],
    default: "India",
    immutable: true
  },

  currency: {
    type: String,
    enum: ["INR"],
    default: "INR",
    immutable: true
  },

  revision: {
    type: Number,
    required: true,
    default: 0,
    min: 0,
    validate: Number.isSafeInteger
  },

  updatedBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "Admin",
    default: null
  }
}, {
  collection: "shipping_settings",
  timestamps: true,
  versionKey: false
});

module.exports = mongoose.model(
  "ShippingSettings",
  schema
);
