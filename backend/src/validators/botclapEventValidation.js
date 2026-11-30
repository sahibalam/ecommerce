"use strict";

const { z } = require("zod");

const EVENT_FEATURES = Object.freeze({
  "customer.registered": "customerSyncEnabled",
  "order.confirmed": "orderConfirmationEnabled",
  "payment.confirmed": "paymentConfirmationEnabled",
  "order.shipped": "shipmentUpdatesEnabled",
  "order.delivered": "deliveryConfirmationEnabled",
  "cart.abandoned": "abandonedCartEnabled",
  "review.requested": "reviewRequestEnabled",
  "purchase.reminder": "repeatPurchaseEnabled"
});

const objectId = z.string()
  .length(24)
  .regex(/^[a-f0-9]{24}$/);

const eventSchema = z.strictObject({
  eventType: z.enum(Object.keys(EVENT_FEATURES)),
  entityId: objectId,
  occurrence: z.string()
    .min(1)
    .max(80)
    .regex(/^[a-zA-Z0-9_-]+$/),
  occurredAt: z.iso.datetime(),
  integrationRevision: z.number()
    .int()
    .nonnegative()
    .max(Number.MAX_SAFE_INTEGER)
});

module.exports = {
  EVENT_FEATURES,
  eventSchema
};
