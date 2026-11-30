"use strict";

const mongoose = require("mongoose");

const schema = new mongoose.Schema({
  _id: {
    type: String,
    required: true
  },

  customerType: {
    type: String,
    enum: ["registered", "guest"],
    required: true,
    immutable: true
  },

  referenceId: {
    type: mongoose.Schema.Types.ObjectId,
    required: true,
    immutable: true
  },

  integrationRevision: {
    type: Number,
    required: true,
    min: 0,
    immutable: true,
    validate: Number.isSafeInteger
  },

  status: {
    type: String,
    enum: [
      "pending",
      "processing",
      "retry",
      "accepted",
      "failed",
      "cancelled"
    ],
    default: "pending"
  },

  refreshRequested: {
    type: Boolean,
    default: false
  },

  attempts: {
    type: Number,
    default: 0,
    min: 0,
    max: 6
  },

  nextAttemptAt: {
    type: Date,
    default: Date.now
  },

  lockToken: {
    type: String,
    default: null,
    select: false
  },

  lockedUntil: {
    type: Date,
    default: null
  },

  lastErrorCode: {
    type: String,
    default: null,
    maxlength: 80
  },

  finishedAt: {
    type: Date,
    default: null
  }
}, {
  collection: "botclap_customer_sync_jobs",
  timestamps: true,
  versionKey: false,
  strict: "throw",
  autoIndex: false,
  autoCreate: false
});

schema.index({
  status: 1,
  nextAttemptAt: 1,
  _id: 1
});

schema.index({
  status: 1,
  lockedUntil: 1
});

module.exports =
  mongoose.models.BotClapCustomerSyncJob ||
  mongoose.model("BotClapCustomerSyncJob", schema);
