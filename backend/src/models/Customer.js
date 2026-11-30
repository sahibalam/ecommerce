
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

  verifiedPhoneNumber: {
    type: String,
    default: "",
    maxlength: 16,
    select: false
  },

  phoneVerifiedAt: {
    type: Date,
    default: null,
    select: false
  },

  consentSyncIntegrationRevision: {
    type: String,
    default: "",
    select: false
  },

  consentSyncPending: {
    type: Boolean,
    default: false,
    select: false
  },

  consentSyncRevision: {
    type: String,
    default: "",
    select: false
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

    marketingConsentUpdatedAt: {
      type: Date,
      default: null
    },

    marketingConsentPolicyVersion: {
      type: String,
      default: ""
    },
    recordedAt: {
      type: Date,
      default: null
    },
    policyVersion: {
      type: String,
      default: ""
    },

    updatedAt: {
      type: Date,
      default: null
    }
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

customerSchema.index(
  { verifiedPhoneNumber: 1 },
  {
    name: "uq_customer_verified_phone_v1",
    unique: true,
    partialFilterExpression: {
      verifiedPhoneNumber: {
        $type: "string",
        $gt: ""
      }
    }
  }
);

module.exports =
  mongoose.models.Customer ||
  mongoose.model("Customer", customerSchema);
