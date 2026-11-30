"use strict";

const Customer = require("../models/Customer");
const Order = require("../models/Order");
const Settings = require("../models/BotClapIntegration");

const enqueueService =
  require("./botclapCustomerEnqueueService");

function createReconciliationService({
  CustomerModel = Customer,
  OrderModel = Order,
  SettingsModel = Settings,
  enqueue = enqueueService,
  isEnabled = () =>
    process.env.BOTCLAP_CUSTOMER_ENQUEUE_ENABLED === "true"
} = {}) {

  async function reconcile({
    since,
    customerCursor = null,
    guestCursor = null,
    limit = 25
  } = {}) {

    const summary = {
      enabled: isEnabled(),
      scanned: 0,
      queued: 0,
      skipped: 0,
      errors: 0,
      customerCursor,
      guestCursor,
      customersComplete: false,
      guestsComplete: false
    };

    if (!summary.enabled) return summary;

    if (
      !(since instanceof Date) ||
      !Number.isFinite(since.getTime()) ||
      since.getTime() > Date.now()
    ) {
      throw new Error("VALID_RECONCILIATION_START_REQUIRED");
    }

    if (
      !Number.isInteger(limit) ||
      limit < 1 ||
      limit > 100
    ) {
      throw new Error("INVALID_RECONCILIATION_LIMIT");
    }

    for (const cursor of [customerCursor, guestCursor]) {
      if (
        cursor !== null &&
        (
          typeof cursor !== "string" ||
          cursor.length !== 24 ||
          !/^[a-f0-9]{24}$/.test(cursor)
        )
      ) {
        throw new Error("INVALID_RECONCILIATION_CURSOR");
      }
    }

    const settings = await SettingsModel.findById("store")
      .select(
        "enabled customerSyncEnabled contactsWriteAllowed connectionStatus revision"
      )
      .lean();

    if (
      settings?.enabled !== true ||
      settings?.customerSyncEnabled !== true ||
      settings?.contactsWriteAllowed !== true ||
      settings?.connectionStatus !== "connected"
    ) {
      return {
        ...summary,
        skippedReason: "CUSTOMER_SYNC_DISABLED"
      };
    }

    async function scan({
      Model,
      filter,
      projection,
      cursor,
      cursorKey,
      completeKey,
      handler
    }) {

      if (!isEnabled()) return;

      const query = {
        ...filter,

        "communicationConsent.crmConsent": true,

        "communicationConsent.recordedAt": {
          $gte: since,
          $lte: new Date()
        }
      };

      if (cursor) {
        query._id = { $gt: cursor };
      }

      const records = await Model.find(query)
        .select(projection)
        .sort({ _id: 1 })
        .limit(limit)
        .maxTimeMS(5000)
        .lean();

      let processed = 0;

      for (const record of records) {
        if (!isEnabled()) break;

        summary.scanned++;

        const result = await handler(record);

        if (
          result.reason === "CUSTOMER_ENQUEUE_UNAVAILABLE"
        ) {
          summary.errors++;

          // Keep cursor before failed record.
          // Next invocation can retry it.
          break;
        }

        if (result.queued) {
          summary.queued++;
        } else {
          summary.skipped++;
        }

        summary[cursorKey] = String(record._id);

        processed++;
      }

      summary[completeKey] =
        processed === records.length &&
        records.length < limit;
    }

    await scan({
      Model: CustomerModel,

      filter: {
        isActive: true
      },

      projection:
        "_id firstName lastName email phoneNumber " +
        "isActive communicationConsent",

      cursor: customerCursor,
      cursorKey: "customerCursor",
      completeKey: "customersComplete",

      handler: record =>
        enqueue.enqueueRegisteredCustomer(record)
    });

    await scan({
      Model: OrderModel,

      filter: {
        customerId: null,
        paymentStatus: "paid",
        status: { $ne: "cancelled" }
      },

      projection:
        "_id customerId email deliveryAddress " +
        "paymentStatus status communicationConsent",

      cursor: guestCursor,
      cursorKey: "guestCursor",
      completeKey: "guestsComplete",

      handler: record =>
        enqueue.enqueueGuestOrder(record)
    });

    return summary;
  }

  return { reconcile };
}

module.exports = {
  ...createReconciliationService(),
  createReconciliationService
};
