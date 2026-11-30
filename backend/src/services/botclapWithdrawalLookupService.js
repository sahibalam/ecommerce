"use strict";

const Settings = require("../models/BotClapIntegration");

const {
  decryptApiKey,
  isValidApiKey
} = require("./botclapCredentialService");

const STATUS_URL =
  "https://botclap.com/api/integrations/v2/contacts/consent/status";

function unavailable() {
  return { withdrawalChecked: false };
}

async function readSettings() {
  return Settings.findById("store")
    .select("+credential")
    .lean();
}

function createWithdrawalLookup({
  loadSettings = readSettings,
  decrypt = decryptApiKey,
  validateKey = isValidApiKey,
  fetchImpl = globalThis.fetch,

  isEnabled = () =>
    process.env.BOTCLAP_CUSTOMER_V2_ENABLED === "true" &&
    process.env.BOTCLAP_WITHDRAWAL_LOOKUP_ENABLED === "true"
} = {}) {

  async function checkWithdrawal(job) {
    if (!isEnabled()) return unavailable();

    if (
      job?.customerType !== "registered" ||
      !/^[a-f0-9]{24}$/.test(String(job.referenceId)) ||
      !Number.isSafeInteger(job.integrationRevision) ||
      job.integrationRevision < 0
    ) {
      return unavailable();
    }

    try {
      const settings = await loadSettings();

      if (
        settings?.enabled !== true ||
        settings?.customerSyncEnabled !== true ||
        settings?.contactsWriteAllowed !== true ||
        settings?.connectionStatus !== "connected" ||
        settings?.revision !== job.integrationRevision ||
        !settings?.credential
      ) {
        return unavailable();
      }

      const key = decrypt(settings.credential);

      if (!validateKey(key) || !isEnabled()) {
        return unavailable();
      }

      const response = await fetchImpl(STATUS_URL, {
        method: "POST",
        redirect: "error",
        cache: "no-store",
        signal: AbortSignal.timeout(5000),

        headers: {
          Authorization: "Bearer " + key,
          "Content-Type": "application/json",
          Accept: "application/json"
        },

        body: JSON.stringify({
          referenceId: String(job.referenceId)
        })
      });

      if (!response.ok || !response.body) {
        await response.body?.cancel().catch(() => {});
        return unavailable();
      }

      const reader = response.body.getReader();
      const chunks = [];
      let size = 0;

      try {
        while (true) {
          const { done, value } = await reader.read();

          if (done) break;

          size += value.byteLength;

          if (size > 4096) {
            return unavailable();
          }

          chunks.push(Buffer.from(value));
        }
      } finally {
        await reader.cancel().catch(() => {});
        reader.releaseLock();
      }

      const result = JSON.parse(
        Buffer.concat(chunks).toString("utf8")
      );

      if (
        result.success !== true ||
        result.withdrawalChecked !== true ||
        typeof result.crmWithdrawn !== "boolean" ||
        typeof result.marketingWithdrawn !== "boolean"
      ) {
        return unavailable();
      }

      const latest = await loadSettings();

      if (
        !isEnabled() ||
        latest?.revision !== job.integrationRevision ||
        latest?.enabled !== true ||
        latest?.customerSyncEnabled !== true ||
        latest?.contactsWriteAllowed !== true ||
        latest?.connectionStatus !== "connected" ||
        !latest?.credential ||
        decrypt(latest.credential) !== key
      ) {
        return unavailable();
      }

      return {
        withdrawalChecked: true,
        crmWithdrawn: result.crmWithdrawn,
        existingOptOut: result.crmWithdrawn,
        marketingWithdrawn:
          result.crmWithdrawn ||
          result.marketingWithdrawn
      };

    } catch {
      return unavailable();
    }
  }

  return { checkWithdrawal };
}

module.exports = {
  ...createWithdrawalLookup(),
  createWithdrawalLookup,
  STATUS_URL
};
