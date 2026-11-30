"use strict";

const Customer = require("../models/Customer");
const { randomUUID } = require("node:crypto");

const consentBinding = require(
  "./botclapConsentBindingService"
);

const {
  customerConsentSchema
} = require("../validators/customerConsentValidation");

function fail(statusCode, code, message) {
  const error = new Error(message);
  error.statusCode = statusCode;
  error.code = code;
  throw error;
}

function presentConsent(customer) {
  const consent = customer?.communicationConsent;

  const crmConsent = consent?.crmConsent === true;

  return {
    crmConsent,
    marketingConsent:
      consent?.marketingConsent === true,
    recordedAt: consent?.recordedAt || null,
    policyVersion: consent?.policyVersion || ""
  };
}

function createConsentService({
  CustomerModel = Customer,
  loadConsentBinding = consentBinding.loadSettings
} = {}) {

  const filter = customerId => ({
    _id: customerId,
    role: "customer",
    isActive: true
  });

  async function getConsent(customerId) {
    const customer = await CustomerModel.findOne(
      filter(customerId)
    ).select("communicationConsent").lean();

    if (!customer) {
      fail(
        401,
        "CUSTOMER_SESSION_INVALID",
        "Customer account unavailable"
      );
    }

    return presentConsent(customer);
  }

  async function updateConsent(customerId, input) {
    const parsed = customerConsentSchema.safeParse(input);

    if (!parsed.success) {
      fail(
        400,
        "INVALID_CUSTOMER_CONSENT",
        "Invalid communication preferences"
      );
    }

    const customer = await CustomerModel.findOne(
      filter(customerId)
    ).select("communicationConsent").lean();

    if (!customer) {
      fail(
        401,
        "CUSTOMER_SESSION_INVALID",
        "Customer account unavailable"
      );
    }

    const previous = presentConsent(customer);
    const next = parsed.data;

    if (
      previous.crmConsent === next.crmConsent &&
      previous.marketingConsent === next.marketingConsent
    ) {
      return previous;
    }

    const now = new Date();

    const withdrawing =
      (previous.crmConsent && !next.crmConsent) ||
      (previous.marketingConsent && !next.marketingConsent);

    const bindingSettings =
      withdrawing &&
      process.env.BOTCLAP_CONSENT_DELIVERY_ENABLED === "true"
        ? await loadConsentBinding()
        : null;


    // Preserve the original CRM consent start when
    // only marketing preferences change.

    const recordedAt =
      previous.crmConsent &&
      next.crmConsent &&
      previous.recordedAt
        ? previous.recordedAt
        : now;

    const updated = await CustomerModel.findOneAndUpdate(
      {
        ...filter(customerId),
        "communicationConsent.crmConsent":
          customer.communicationConsent?.crmConsent ?? {
            $exists: false
          },
        "communicationConsent.marketingConsent":
          customer.communicationConsent?.marketingConsent ?? {
            $exists: false
          },
        "communicationConsent.recordedAt":
          customer.communicationConsent?.recordedAt ?? null
      },
      {
        $set: {
          "communicationConsent.crmConsent":
            next.crmConsent,

          "communicationConsent.marketingConsent":
            next.marketingConsent,

          "communicationConsent.recordedAt":
            recordedAt,

          "communicationConsent.policyVersion": "v1",

          ...(previous.crmConsent !== next.crmConsent
            ? { "communicationConsent.updatedAt": now }
            : {}),
          ...(previous.marketingConsent !== next.marketingConsent
            ? {
                "communicationConsent.marketingConsentUpdatedAt": now,
                "communicationConsent.marketingConsentPolicyVersion": "v1"
              }
            : {}),
          ...(bindingSettings
            ? {
                consentSyncIntegrationRevision:
                  bindingSettings.integrationRevision
              }
            : {}),

          consentSyncPending: true,
          consentSyncRevision: randomUUID()
        }
      },
      {
        returnDocument: "after",
        runValidators: true
      }
    ).lean();

    if (!updated) {
      fail(
        409,
        "CONSENT_UPDATE_CONFLICT",
        "Preferences changed. Please reload and try again."
      );
    }

    return presentConsent(updated);
  }

  return { getConsent, updateConsent };
}

module.exports = {
  ...createConsentService(),
  createConsentService,
  presentConsent
};
