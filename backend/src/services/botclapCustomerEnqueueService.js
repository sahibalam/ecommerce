"use strict";

const Settings = require("../models/BotClapIntegration");

const queue = require("./botclapCustomerQueueService");

const {
  mapRegisteredCustomer,
  mapGuestCustomer
} = require("./botclapCustomerMapping");

async function readSettings() {
  return Settings.findById("store")
    .select(
      "enabled customerSyncEnabled contactsWriteAllowed connectionStatus revision"
    )
    .lean();
}

function createEnqueueService({
  jobQueue = queue,
  loadSettings = readSettings,
  isEnabled = () =>
    process.env.BOTCLAP_CUSTOMER_ENQUEUE_ENABLED === "true"
} = {}) {

  async function enqueueMapped(
    mapped,
    customerType,
    refresh = false
  ) {
    if (!mapped.eligible) {
      return {
        queued: false,
        reason: mapped.reason
      };
    }

    const settings = await loadSettings();

    if (
      settings?.enabled !== true ||
      settings?.customerSyncEnabled !== true ||
      settings?.contactsWriteAllowed !== true ||
      settings?.connectionStatus !== "connected"
    ) {
      return {
        queued: false,
        reason: "CUSTOMER_SYNC_DISABLED"
      };
    }

    if (!isEnabled()) {
      return {
        queued: false,
        reason: "CUSTOMER_ENQUEUE_DISABLED"
      };
    }

    const input = {
      customerType,
      referenceId: mapped.payload.referenceId,
      integrationRevision: settings.revision
    };

    return refresh
      ? jobQueue.requestRefresh(input, { settings })
      : jobQueue.enqueue(input, { settings });
  }

  async function enqueueRegisteredCustomer(customer) {
    if (!isEnabled()) {
      return {
        queued: false,
        reason: "CUSTOMER_ENQUEUE_DISABLED"
      };
    }

    try {
      return await enqueueMapped(
        mapRegisteredCustomer(
          customer,
          customer?.communicationConsent
        ),
        "registered"
      );

    } catch {
      return {
        queued: false,
        reason: "CUSTOMER_ENQUEUE_UNAVAILABLE"
      };
    }
  }

  async function refreshRegisteredCustomer(customer) {
    if (!isEnabled()) {
      return {
        queued: false,
        reason: "CUSTOMER_ENQUEUE_DISABLED"
      };
    }

    try {
      return await enqueueMapped(
        mapRegisteredCustomer(
          customer,
          customer?.communicationConsent
        ),
        "registered",
        true
      );

    } catch {
      return {
        queued: false,
        reason: "CUSTOMER_ENQUEUE_UNAVAILABLE"
      };
    }
  }

  async function enqueueGuestOrder(order) {
    if (!isEnabled()) {
      return {
        queued: false,
        reason: "CUSTOMER_ENQUEUE_DISABLED"
      };
    }

    try {
      return await enqueueMapped(
        mapGuestCustomer(
          order,
          order?.communicationConsent
        ),
        "guest"
      );

    } catch {
      return {
        queued: false,
        reason: "CUSTOMER_ENQUEUE_UNAVAILABLE"
      };
    }
  }

  return {
    enqueueRegisteredCustomer,
    refreshRegisteredCustomer,
    enqueueGuestOrder
  };
}

module.exports = {
  ...createEnqueueService(),
  createEnqueueService
};
