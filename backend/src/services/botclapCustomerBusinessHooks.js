"use strict";

const Customer = require("../models/Customer");

const enqueue = require(
  "./botclapCustomerEnqueueService"
);

function isV2Mode() {
  return process.env.BOTCLAP_CUSTOMER_V2_ENABLED === "true";
}

function createBusinessHooks({
  CustomerModel = Customer,
  enqueueService = enqueue,
  isEnabled = () =>
    process.env.BOTCLAP_CUSTOMER_ENQUEUE_ENABLED === "true",
  logger = console
} = {}) {

  const skipped = reason => ({
    queued: false,
    reason
  });

  function unavailable() {
    try {
      logger.warn("BOTCLAP_BUSINESS_HOOK_UNAVAILABLE");
    } catch {}

    return skipped("CUSTOMER_ENQUEUE_UNAVAILABLE");
  }

  async function afterRegistration(customer) {
    if (!isEnabled()) {
      return skipped("CUSTOMER_ENQUEUE_DISABLED");
    }

    try {
      if (
        customer?.isActive !== true ||
        (!isV2Mode() &&
          customer?.communicationConsent?.crmConsent !== true)
      ) {
        return skipped("CUSTOMER_NOT_ELIGIBLE");
      }

      const result =
        await enqueueService.enqueueRegisteredCustomer(customer);

      return result?.reason === "CUSTOMER_ENQUEUE_UNAVAILABLE"
        ? unavailable()
        : result;

    } catch {
      return unavailable();
    }
  }

  async function refreshCustomer(customerId) {
    if (!isEnabled()) {
      return skipped("CUSTOMER_ENQUEUE_DISABLED");
    }

    if (!customerId) {
      return skipped("GUEST_SYNC_BLOCKED");
    }

    const id = String(customerId);

    if (
      id.length !== 24 ||
      !/^[a-f0-9]{24}$/.test(id)
    ) {
      return skipped("INVALID_CUSTOMER_ID");
    }

    try {
      const customer = await CustomerModel.findById(id)
        .select(
          "_id role firstName lastName email phoneNumber " +
          "isActive communicationConsent crmProcessingOptOut " +
          "+verifiedPhoneNumber +phoneVerifiedAt"
        )
        .maxTimeMS(3000)
        .lean();

      if (
        !customer ||
        customer.isActive !== true ||
        (!isV2Mode() &&
          customer.communicationConsent?.crmConsent !== true)
      ) {
        return skipped("CUSTOMER_NOT_ELIGIBLE");
      }

      if (!isEnabled()) {
        return skipped("CUSTOMER_ENQUEUE_DISABLED");
      }

      const result =
        await enqueueService.refreshRegisteredCustomer(customer);

      return result?.reason === "CUSTOMER_ENQUEUE_UNAVAILABLE"
        ? unavailable()
        : result;

    } catch {
      return unavailable();
    }
  }

  async function afterPayment(order) {
    if (
      order?.paymentStatus !== "paid" ||
      order?.status === "cancelled" ||
      (!isV2Mode() &&
        order?.communicationConsent?.crmConsent !== true)
    ) {
      return skipped("ORDER_NOT_ELIGIBLE");
    }

    return refreshCustomer(order.customerId);
  }

  async function afterCancellation(order) {
    if (
      order?.status !== "cancelled" ||
      (!isV2Mode() &&
        order?.communicationConsent?.crmConsent !== true)
    ) {
      return skipped("ORDER_NOT_ELIGIBLE");
    }

    return refreshCustomer(order.customerId);
  }

  return {
    afterRegistration,
    refreshCustomer,
    afterPayment,
    afterCancellation
  };
}

module.exports = {
  ...createBusinessHooks(),
  createBusinessHooks
};
