"use strict";

const mongoose = require("mongoose");

const {
  EVENT_FEATURES
} = require("../validators/botclapEventValidation");

const schema = new mongoose.Schema({
  _id: {
    type: String,
    required: true,
    match: /^[a-f0-9]{64}$/
  },

  eventType: {
    type: String,
    enum: Object.keys(EVENT_FEATURES),
    required: true,
    immutable: true
  },

  entityId: {
    type: String,
    required: true,
    immutable: true,
    match: /^[a-f0-9]{24}$/
  },

  occurrence: {
    type: String,
    required: true,
    immutable: true,
    maxlength: 80
  },

  occurredAt: {
    type: Date,
    required: true,
    immutable: true
  },

  integrationRevision: {
    type: Number,
    required: true,
    immutable: true,
    min: 0,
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
    default: "pending",
    required: true
  },

  attempts: {
    type: Number,
    default: 0,
    min: 0,
    max: 6,
    validate: Number.isSafeInteger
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

  acceptedAt: {
    type: Date,
    default: null
  },

  finishedAt: {
    type: Date,
    default: null
  }

}, {
  collection: "botclap_event_outbox",
  timestamps: true,
  strict: "throw",
  autoCreate: false,
  autoIndex: false,
  versionKey: false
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

schema.index({
  eventType: 1,
  createdAt: -1
});

module.exports = mongoose.model(
  "BotClapEventOutbox",
  schema
);
