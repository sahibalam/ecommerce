"use strict";

const mongoose = require("mongoose");

const schema = new mongoose.Schema({
  _id: {
    type: String,
    required: true,
    match: /^[a-f0-9]{64}$/
  },

  legacyEventId: {
    type: String,
    required: true,
    immutable: true,
    match: /^[a-f0-9]{64}$/
  },

  clientId: {
    type: String,
    required: true,
    immutable: true,
    match: /^[a-f0-9]{24}$/
  },

  integrationId: {
    type: String,
    required: true,
    immutable: true,
    match: /^[a-f0-9]{24}$/
  },

  integrationRevision: {
    type: Number,
    required: true,
    immutable: true,
    min: 0,
    validate: Number.isSafeInteger
  }

}, {
  collection: "botclap_event_transport_aliases",
  timestamps: true,
  strict: "throw",
  autoCreate: false,
  autoIndex: false,
  versionKey: false
});

module.exports =
  mongoose.models.BotClapEventTransportAlias ||
  mongoose.model(
    "BotClapEventTransportAlias",
    schema
  );
