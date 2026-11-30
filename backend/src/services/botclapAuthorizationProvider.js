"use strict";

const crypto = require("node:crypto");
const Settings = require("../models/BotClapIntegration");

const {
  decryptApiKey,
  isValidApiKey
} = require("./botclapCredentialService");

async function readSettings() {
  return Settings.findById("store")
    .select("+credential")
    .lean();
}

function createAuthorizationProvider({
  loadSettings = readSettings,
  decrypt = decryptApiKey,
  validateKey = isValidApiKey,
  env = process.env
} = {}) {

  async function loadAuthorization(job) {
    if (
      env.BOTCLAP_CUSTOMER_V2_ENABLED !== "true" ||
      env.BOTCLAP_PROCESSING_APPROVED !== "true"
    ) {
      return null;
    }

    try {
      if (
        job?.customerType !== "registered" ||
        !Number.isSafeInteger(job.integrationRevision) ||
        job.integrationRevision < 0
      ) {
        return null;
      }

      const settings = await loadSettings();

      if (
        settings?.enabled !== true ||
        settings?.customerSyncEnabled !== true ||
        settings?.contactsWriteAllowed !== true ||
        settings?.connectionStatus !== "connected" ||
        settings?.revision !== job.integrationRevision ||
        String(settings.revision) !==
          env.BOTCLAP_APPROVED_INTEGRATION_REVISION ||
        !settings.credential
      ) {
        return null;
      }

      const key = decrypt(settings.credential);

      if (!validateKey(key)) return null;

      const fingerprint = crypto
        .createHash("sha256")
        .update(key)
        .digest("hex");

      if (
        fingerprint !== env.BOTCLAP_APPROVED_KEY_SHA256
      ) {
        return null;
      }

      const policyVersion =
        env.BOTCLAP_PROCESSING_POLICY_VERSION;

      const approvalReference =
        env.BOTCLAP_PROCESSING_APPROVAL_REFERENCE;

      const approvedAt =
        env.BOTCLAP_PROCESSING_APPROVED_AT;

      const expiresAt =
        env.BOTCLAP_PROCESSING_EXPIRES_AT;

      if (
        !policyVersion?.trim() ||
        policyVersion.length > 100 ||
        !approvalReference?.trim() ||
        approvalReference.length > 200 ||
        !Number.isFinite(Date.parse(approvedAt)) ||
        Date.parse(approvedAt) > Date.now() ||
        !Number.isFinite(Date.parse(expiresAt)) ||
        Date.parse(expiresAt) <= Date.now()
      ) {
        return null;
      }

      return {
        enabled: true,
        policyVersion,
        approvalReference,
        approvedAt: new Date(approvedAt).toISOString(),

        purchaseHistoryAuthorized:
          false
      };

    } catch {
      return null;
    }
  }

  return { loadAuthorization };
}

module.exports = {
  ...createAuthorizationProvider(),
  createAuthorizationProvider
};
