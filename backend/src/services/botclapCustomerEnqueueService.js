"use strict";

const Settings = require("../models/BotClapIntegration");

const queue = require("./botclapCustomerQueueService");

const {
  mapRegisteredCustomer,
  mapGuestCustomer
} = require("./botclapCustomerMapping");

const {
  evaluateCustomer
} = require("./botclapCrmEligibilityService");

function mapQueueCustomer(customer) {
  if (
    process.env.BOTCLAP_CUSTOMER_V2_ENABLED !== "true"
  ) {
    return mapRegisteredCustomer(
      customer,
      customer?.communicationConsent
    );
  }

  const consent = customer?.communicationConsent;

  if (
    customer?.role !== "customer" ||
    customer?.crmProcessingOptOut === true ||
    (
      consent?.crmConsent === false &&
      consent?.updatedAt
    )
  ) {
    return {
      eligible: false,
      reason: "CUSTOMER_NOT_ELIGIBLE"
    };
  }

  // This check permits internal queueing only.
  // It does not authorize external data sharing.
  const eligibility = evaluateCustomer(customer, {
    dataSharingAuthorized: true
  });

  if (!eligibility.eligible) return eligibility;

  const referenceId = String(customer._id || "");

  if (!/^[a-f0-9]{24}$/.test(referenceId)) {
    return {
      eligible: false,
      reason: "INVALID_CUSTOMER_ID"
    };
  }

  return {
    eligible: true,
    payload: { referenceId }
  };
}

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
        mapQueueCustomer(customer),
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
        mapQueueCustomer(customer),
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

  async function enqueueGuestOrder() {
    return {
      queued: false,
      reason: "GUEST_PHONE_OWNERSHIP_UNVERIFIED"
    };
  }

  return {
    enqueueRegisteredCustomer,
    refreshRegisteredCustomer,
    enqueueGuestOrder
  };
}

module.exports = {
  ...createEnqueueService(),
  createEnqueueService,
  mapQueueCustomer
};
