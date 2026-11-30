"use strict";

const Customer = require("../models/Customer");

const enqueue = require(
  "./botclapCustomerEnqueueService"
);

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
        customer?.communicationConsent?.crmConsent !== true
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
          "_id firstName lastName email phoneNumber " +
          "isActive communicationConsent"
        )
        .maxTimeMS(3000)
        .lean();

      if (
        !customer ||
        customer.isActive !== true ||
        customer.communicationConsent?.crmConsent !== true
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
      order?.communicationConsent?.crmConsent !== true
    ) {
      return skipped("ORDER_NOT_ELIGIBLE");
    }

    return refreshCustomer(order.customerId);
  }

  async function afterCancellation(order) {
    if (
      order?.status !== "cancelled" ||
      order?.communicationConsent?.crmConsent !== true
    ) {
      return skipped("ORDER_NOT_ELIGIBLE");
    }

    return refreshCustomer(order.customerId);
  }

  return {
    afterRegistration,
    afterPayment,
    afterCancellation
  };
}

module.exports = {
  ...createBusinessHooks(),
  createBusinessHooks
};
