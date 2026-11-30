"use strict";

const Customer = require("../models/Customer");

const delivery = require(
  "./botclapConsentDeliveryService"
);

function createBatchService({
  CustomerModel = Customer,
  deliver = delivery.deliver,
  isEnabled = () =>
    process.env.BOTCLAP_CONSENT_DELIVERY_ENABLED === "true"
} = {}) {

  async function processBatch({
    settings,
    expectedRevision,
    loadSettings,
    limit = 5,
    deadline = Date.now() + 20000
  } = {}) {

    const result = {
      enabled: isEnabled(),
      examined: 0,
      acknowledged: 0,
      pending: 0
    };

    if (!result.enabled) return result;

    if (
      !settings ||
      !settings.credential ||
      !expectedRevision ||
      typeof loadSettings !== "function"
    ) {
      return {
        ...result,
        code: "INTEGRATION_BINDING_REQUIRED"
      };
    }

    if (
      !Number.isInteger(limit) ||
      limit < 1 ||
      limit > 10
    ) {
      throw new Error("INVALID_BATCH_LIMIT");
    }

    const customers = await CustomerModel.find({
      consentSyncPending: true,
      consentSyncIntegrationRevision: expectedRevision,
      $or: [
        {
          "communicationConsent.crmConsent": false,
          "communicationConsent.updatedAt": {
            $type: "date"
          }
        },
        {
          "communicationConsent.marketingConsent": false,
          "communicationConsent.marketingConsentUpdatedAt": {
            $type: "date"
          }
        }
      ]
    })
      .select(
        "communicationConsent " +
        "+consentSyncPending " +
        "+consentSyncRevision " +
        "+consentSyncIntegrationRevision"
      )
      .sort({ _id: 1 })
      .limit(limit)
      .maxTimeMS(3000)
      .lean();

    for (const customer of customers) {

      if (
        !isEnabled() ||
        deadline - Date.now() < 10000
      ) break;

      result.examined++;

      const current = await loadSettings();

      if (
        !current ||
        current.integrationRevision !== expectedRevision
      ) {
        result.code = "INTEGRATION_CHANGED";
        break;
      }

      const response = await deliver(
        customer,
        current
      );

      if (response.acknowledged === true) {
        result.acknowledged++;
      } else {
        result.pending++;
      }
    }

    return result;
  }

  return { processBatch };
}

module.exports = {
  ...createBatchService(),
  createBatchService
};
