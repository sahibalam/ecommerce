"use strict";
const Settings = require("../models/BotClapIntegration");
const outbox = require("./botclapEventOutboxService");
function createOrderEventHooks({loadSettings = () => Settings.findById("store").select("enabled connectionStatus revision orderConfirmationEnabled paymentConfirmationEnabled shipmentUpdatesEnabled deliveryConfirmationEnabled").maxTimeMS(3000).lean(), enqueue = outbox.enqueue, enabled = () => process.env.BOTCLAP_ORDER_EVENT_ENQUEUE_ENABLED === "true"} = {}) {
  async function record(order, types) {
    if (!enabled() || !order || order.paymentStatus !== "paid" || order.status === "cancelled") return [];
    if (process.env.BOTCLAP_NOTIFICATION_TEST_MODE !== "false") {
      const allowedPhone =
        process.env.BOTCLAP_NOTIFICATION_TEST_RECIPIENT || "";

      if (
        process.env.BOTCLAP_NOTIFICATION_TEST_MODE !== "true" ||
        !/^91[6-9]\d{9}$/.test(allowedPhone) ||
        order.deliveryAddress?.phoneNumber !== "+" + allowedPhone
      ) return [];
    }

    const id = String(order._id || "");
    if (!/^[a-f0-9]{24}$/.test(id)) return [];
    const results = [];
    try {
      const settings = await loadSettings();
      if (!settings || settings.enabled !== true || settings.connectionStatus !== "connected" || !Number.isSafeInteger(settings.revision) || settings.revision < 0) return [];
      const dates = {"order.confirmed": order.confirmedAt, "payment.confirmed": order.confirmedAt, "order.shipped": order.shipment?.shippedAt, "order.delivered": order.shipment?.deliveredAt};
      for (const type of types) {
        if (!enabled() || !Object.hasOwn(dates,type) || !dates[type]) continue;
        if (type === "order.shipped" && !["shipped","delivered"].includes(order.status)) continue;
        if (type === "order.delivered" && order.status !== "delivered") continue;
        const date = new Date(dates[type]);
        if (!Number.isFinite(date.getTime()) || date.getTime() > Date.now()) continue;
        results.push(await enqueue({eventType:type, entityId:id, occurrence:"initial", occurredAt:date.toISOString(), integrationRevision:settings.revision},{settings}));
      }
    } catch { console.warn("BOTCLAP_ORDER_EVENT_ENQUEUE_UNAVAILABLE"); }
    return results;
  }
  return {record};
}
module.exports = {...createOrderEventHooks(), createOrderEventHooks};
