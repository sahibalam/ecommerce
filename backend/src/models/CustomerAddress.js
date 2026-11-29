const mongoose = require("mongoose");
const states = require("../constants/indianStates");

const text = (maxlength, required = true) => ({
  type: String,
  trim: true,
  maxlength,
  required,
  ...(required ? {} : { default: "" })
});

const schema = new mongoose.Schema({
  customerId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "Customer",
    required: true,
    immutable: true
  },

  label: {
    type: String,
    enum: ["Home", "Office", "Other"],
    required: true
  },

  recipientName: text(100),

  phoneNumber: {
    ...text(13),
    match: /^\+91[6-9]\d{9}$/
  },

  alternatePhoneNumber: {
    ...text(13, false),
    match: /^(?:|\+91[6-9]\d{9})$/
  },

  addressLine1: text(200),
  addressLine2: text(200),
  landmark: text(150, false),
  city: text(100),

  state: {
    type: String,
    enum: states,
    required: true
  },

  pincode: {
    type: String,
    required: true,
    match: /^[1-9]\d{5}$/
  },

  country: {
    type: String,
    enum: ["India"],
    default: "India",
    required: true
  },

  isDefault: {
    type: Boolean,
    default: false,
    required: true
  }

}, {
  collection: "customer_addresses",
  timestamps: true,
  versionKey: false
});

schema.index({
  customerId: 1,
  createdAt: 1
});

schema.index(
  { customerId: 1 },
  {
    unique: true,
    partialFilterExpression: {
      isDefault: true
    },
    name: "unique_customer_default_address"
  }
);

module.exports =
  mongoose.models.CustomerAddress ||
  mongoose.model("CustomerAddress", schema);
