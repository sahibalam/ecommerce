"use strict";

const mongoose = require("mongoose");

const credentialSchema = new mongoose.Schema({
  version: {
    type: Number,
    enum: [1],
    required: true
  },
  iv: {
    type: String,
    required: true
  },
  ciphertext: {
    type: String,
    required: true
  },
  authTag: {
    type: String,
    required: true
  }
}, {
  _id: false,
  strict: "throw"
});

const trackingAuthorizationSchema = new mongoose.Schema({
  enabled: {
    type: Boolean,
    default: false
  },
  revision: {
    type: Number,
    default: 0,
    min: 0,
    validate: Number.isSafeInteger
  },
  authorizedAt: {
    type: Date,
    default: null
  },
  authorizedBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: "Admin",
    default: null
  },
  revokedAt: {
    type: Date,
    default: null
  },
  integrationId: { type: String, default: "", match: /^(?:[a-f0-9]{24})?$/ },
  clientId: { type: String, default: "", match: /^(?:[a-f0-9]{24})?$/ },
  wabaId: { type: String, default: "", match: /^(?:[0-9]{5,30})?$/ },
  credentialFingerprint: {
    type: String,
    default: "",
    match: /^(?:[a-f0-9]{64})?$/
  }
}, {
  _id: false,
  strict: "throw"
});

const schema = new mongoose.Schema({
  _id: {
    type: String,
    default: "store"
  },

  enabled: {
    type: Boolean,
    default: false,
    required: true
  },

  credential: {
    type: credentialSchema,
    default: null,
    select: false
  },

  keyPrefix: {
    type: String,
    default: "",
    maxlength: 40
  },

  businessName: {
    type: String,
    default: "",
    maxlength: 200
  },

  whatsappNumber: {
    type: String,
    default: "",
    match: /^(?:[1-9][0-9]{7,14})?$/
  },

  connectionStatus: {
    type: String,
    enum: ["not_connected", "connected", "failed"],
    default: "not_connected"
  },

  lastTestedAt: {
    type: Date,
    default: null
  },

  storefrontChatEnabled: {
    type: Boolean,
    default: false
  },

  contactsWriteAllowed: {
    type: Boolean,
    default: false
  },

  customerSyncEnabled: {
    type: Boolean,
    default: false
  },

  orderConfirmationEnabled: {
    type: Boolean,
    default: false
  },

  paymentConfirmationEnabled: {
    type: Boolean,
    default: false
  },

  shipmentUpdatesEnabled: {
    type: Boolean,
    default: false
  },

  deliveryConfirmationEnabled: {
    type: Boolean,
    default: false
  },

  orderTrackingAuthorization: {
    type: trackingAuthorizationSchema,
    default: () => ({})
  },

  abandonedCartEnabled: {
    type: Boolean,
    default: false
  },

  reviewRequestEnabled: {
    type: Boolean,
    default: false
  },

  repeatPurchaseEnabled: {
    type: Boolean,
    default: false
  },

  revision: {
    type: Number,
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
  collection: "botclap_integration_settings",
  timestamps: true,
  versionKey: false,
  strict: "throw",
  autoCreate: false,
  autoIndex: false,

  toJSON: {
    transform(doc, result) {
      delete result.credential;
      return result;
    }
  },

  toObject: {
    transform(doc, result) {
      delete result.credential;
      return result;
    }
  }
});

module.exports = mongoose.model(
  "BotClapIntegration",
  schema
);
