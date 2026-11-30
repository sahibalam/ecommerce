"use strict";

const {
  evaluateProcessingAuthorization
} = require("./botclapProcessingAuthorization");

const {
  customerSyncV2Schema
} = require("../validators/botclapCustomerV2Validation");

const purchases = require(
  "./botclapPurchaseAttributesService"
);

function createV2PayloadService({
  purchaseService = purchases
} = {}) {

  async function buildPayload(
    customer,
    authorization,
    withdrawalStatus
  ) {
    const eligibility = evaluateProcessingAuthorization(
      customer,
      authorization,
      withdrawalStatus
    );

    if (!eligibility.authorized) {
      return {
        eligible: false,
        reason: eligibility.reason
      };
    }

    const payload = {
      version: 2,
      source: "ecommerce",
      customerType: "registered",

      referenceId: String(customer._id),

      name: [
        customer.firstName,
        customer.lastName
      ].filter(Boolean).join(" "),

      phoneNumber: eligibility.phoneNumber,

      email: customer.email,

      phoneVerifiedAt:
        new Date(customer.phoneVerifiedAt).toISOString(),

      processingAuthorization: {
        type: eligibility.authorizationType,
        policyVersion: eligibility.policyVersion,
        approvalReference: eligibility.approvalReference,
        approvedAt: eligibility.approvedAt,

        purchaseHistoryAuthorized: false
      },

      marketingConsent: false
    };

    if (!customerSyncV2Schema.safeParse(payload).success) {
      return {
        eligible: false,
        reason: "INVALID_CUSTOMER_DATA"
      };
    }

    const parsed = customerSyncV2Schema.safeParse(payload);

    if (!parsed.success) {
      return {
        eligible: false,
        reason: "INVALID_V2_PAYLOAD"
      };
    }

    return {
      eligible: true,
      payload: parsed.data
    };
  }

  return { buildPayload };
}

module.exports = {
  ...createV2PayloadService(),
  createV2PayloadService
};
