"use strict";

const Customer = require("../models/Customer");
const Settings = require("../models/BotClapIntegration");

const {
  decryptApiKey,
  isValidApiKey
} = require("./botclapCredentialService");

const WITHDRAWAL_URL =
  "https://botclap.com/api/integrations/v1/contacts/consent/withdraw";

function createConsentDeliveryService({
  CustomerModel = Customer,
  SettingsModel = Settings,
  decrypt = decryptApiKey,
  validateKey = isValidApiKey,
  fetchImpl = globalThis.fetch,
  isEnabled = () =>
    process.env.BOTCLAP_CONSENT_DELIVERY_ENABLED === "true"
} = {}) {

  async function deliver(customer, settings) {

    if (!isEnabled()) {
      return { accepted: false, code: "DISABLED" };
    }

    const referenceId = String(customer?._id || "");
    const revision = customer?.consentSyncRevision;

    if (
      !/^[a-f0-9]{24}$/.test(referenceId) ||
      typeof revision !== "string" ||
      !/^[a-f0-9-]{36}$/.test(revision) ||
      customer.consentSyncPending !== true
    ) {
      return {
        accepted: false,
        code: "INVALID_PENDING_CONSENT"
      };
    }

    if (
      !customer.consentSyncIntegrationRevision ||
      customer.consentSyncIntegrationRevision !==
        settings?.integrationRevision
    ) {
      return {
        accepted: false,
        code: "INTEGRATION_BINDING_REQUIRED"
      };
    }

    const consent = customer.communicationConsent;

    const crmWithdrawn =
      consent?.crmConsent === false &&
      Number.isFinite(Date.parse(consent?.updatedAt)) &&
      Date.parse(consent.updatedAt) <= Date.now();

    const marketingWithdrawn =
      crmWithdrawn ||
      (
        consent?.marketingConsent === false &&
        Number.isFinite(
          Date.parse(consent?.marketingConsentUpdatedAt)
        ) &&
        Date.parse(
          consent.marketingConsentUpdatedAt
        ) <= Date.now()
      );

    if (!crmWithdrawn && !marketingWithdrawn) {
      return {
        accepted: false,
        code: "REGRANT_NOT_SUPPORTED"
      };
    }



    if (!settings?.credential) {
      return {
        accepted: false,
        code: "CREDENTIAL_UNAVAILABLE"
      };
    }

    let apiKey;

    try {
      apiKey = decrypt(settings.credential);

      if (!validateKey(apiKey)) {
        throw new Error("INVALID_KEY");
      }
    } catch {
      return {
        accepted: false,
        code: "CREDENTIAL_UNAVAILABLE"
      };
    }

    try {
      if (!isEnabled()) {
        return { accepted: false, code: "DISABLED" };
      }

      const response = await fetchImpl(
        WITHDRAWAL_URL,
        {
          method: "POST",
          redirect: "error",
          cache: "no-store",
          signal: AbortSignal.timeout(8000),
          headers: {
            Authorization: "Bearer " + apiKey,
            "Content-Type": "application/json",
            Accept: "application/json"
          },
          body: JSON.stringify({
            referenceId,
            crmWithdrawn,
            marketingWithdrawn
          })
        }
      );

      if (!response.ok) {
        await response.body?.cancel().catch(() => {});

        return {
          accepted: false,
          code: "UPSTREAM_" + response.status
        };
      }

      if (!response.body) {
        throw new Error("EMPTY_RESPONSE");
      }

      const reader = response.body.getReader();
      const chunks = [];
      let size = 0;

      try {
        while (true) {
          const { done, value } = await reader.read();

          if (done) break;

          size += value.byteLength;

          if (size > 16384) {
            throw new Error("RESPONSE_TOO_LARGE");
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
        result.withdrawalRecorded !== true
      ) {
        return {
          accepted: false,
          code: "INVALID_ACKNOWLEDGEMENT"
        };
      }

      const acknowledgement =
        await CustomerModel.updateOne(
          {
            _id: customer._id,
            consentSyncPending: true,
            consentSyncRevision: revision,
            consentSyncIntegrationRevision:
              customer.consentSyncIntegrationRevision
          },
          {
            $set: {
              consentSyncPending: false
            }
          },
          {
            writeConcern: { w: "majority" }
          }
        );

      return {
        accepted: true,
        acknowledged:
          acknowledgement.matchedCount === 1
      };

    } catch {
      return {
        accepted: false,
        code: "DELIVERY_OR_ACKNOWLEDGEMENT_FAILED"
      };
    }
  }

  return { deliver };
}

module.exports = {
  ...createConsentDeliveryService(),
  createConsentDeliveryService,
  WITHDRAWAL_URL
};
