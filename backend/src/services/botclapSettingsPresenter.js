"use strict";

const {
  BASE_URL,
  normalizeWhatsAppNumber
} = require("./botclapConnectionService");

function presentAdminSettings(record = {}) {
  record = record || {};

  return {
    apiBaseUrl: BASE_URL,

    enabled: record.enabled === true,

    credentialConfigured: Boolean(record.keyPrefix),

    contactsWriteAllowed:
      record.contactsWriteAllowed === true,

    keyPrefix: record.keyPrefix || "",

    businessName: record.businessName || "",

    whatsappNumber: normalizeWhatsAppNumber(
      record.whatsappNumber
    ),

    connectionStatus:
      record.connectionStatus || "not_connected",

    lastTestedAt: record.lastTestedAt || null,

    storefrontChatEnabled:
      record.storefrontChatEnabled === true,

    revision: record.revision || 0,

    automations: {
      customerSync:
        record.enabled === true &&
        record.customerSyncEnabled === true,
      orderConfirmation: false,
      paymentConfirmation: false,
      shipmentUpdates: false,
      deliveryConfirmation: false,
      abandonedCart: false,
      reviewRequest: false,
      repeatPurchase: false
    }
  };
}

function presentPublicSettings(record) {
  const number = normalizeWhatsAppNumber(
    record?.whatsappNumber
  );

  const enabled = Boolean(
    record?.enabled === true &&
    record?.storefrontChatEnabled === true &&
    record?.connectionStatus === "connected" &&
    record?.keyPrefix &&
    number
  );

  return {
    enabled,
    whatsappNumber: enabled ? number : ""
  };
}

module.exports = {
  presentAdminSettings,
  presentPublicSettings
};
