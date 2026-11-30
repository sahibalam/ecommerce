"use strict";

const {
  connectDatabase
} = require("../config/database");

const {
  loadSettings
} = require("../services/botclapConsentBindingService");

const {
  processBatch
} = require("../services/botclapConsentBatchService");

module.exports.handler = async function handler(
  event,
  context = {}
) {
  if (
    process.env.BOTCLAP_CONSENT_DELIVERY_ENABLED !== "true"
  ) {
    return { success: true, enabled: false };
  }

  context.callbackWaitsForEmptyEventLoop = false;

  const remaining = () =>
    typeof context.getRemainingTimeInMillis === "function"
      ? context.getRemainingTimeInMillis()
      : 28000;

  if (remaining() < 15000) {
    return { success: true, skipped: true };
  }

  await connectDatabase();

  const settings = await loadSettings();

  if (!settings) {
    return {
      success: true,
      paused: true,
      code: "APPROVED_BINDING_UNAVAILABLE"
    };
  }

  if (remaining() < 12000) {
    return { success: true, skipped: true };
  }

  const result = await processBatch({
    settings,
    expectedRevision: settings.integrationRevision,
    loadSettings,
    limit: 5,
    deadline: Date.now() + remaining() - 2000
  });

  return { success: true, ...result };
};
