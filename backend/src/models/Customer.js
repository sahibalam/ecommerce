
const mongoose = require("mongoose");

const customerSchema = new mongoose.Schema({
  username: {
    type: String,
    required: true,
    trim: true,
    lowercase: true,
    minlength: 3,
    maxlength: 50,
    match: /^[a-z0-9._-]+$/
  },

  email: {
    type: String,
    required: true,
    trim: true,
    lowercase: true,
    maxlength: 254
  },

  firstName: {
    type: String,
    required: true,
    trim: true,
    maxlength: 80
  },

  lastName: {
    type: String,
    trim: true,
    maxlength: 80,
    default: ""
  },

  phoneNumber: {
    type: String,
    default: "",
    maxlength: 16
  },

  passwordHash: {
    type: String,
    required: true,
    select: false
  },

  role: {
    type: String,
    enum: ["customer"],
    default: "customer",
    required: true
  },

  emailVerified: {
    type: Boolean,
    default: false
  },

  emailVerifiedAt: {
    type: Date,
    default: null
  },

  isActive: {
    type: Boolean,
    default: true
  },

  lastLoginAt: {
    type: Date,
    default: null
  },

  addressRevision: {
    type: Number,
    default: 0,
    min: 0,
    select: false
  },

  passwordChangedAt: {
    type: Date,
    default: null
  }
}, {
  collection: "customers",
  timestamps: true,
  versionKey: false
});

customerSchema.index(
  { username: 1 },
  { unique: true }
);

customerSchema.index(
  { email: 1 },
  { unique: true }
);

module.exports =
  mongoose.models.Customer ||
  mongoose.model("Customer", customerSchema);
