"use strict";

const express = require("express");
const crypto = require("node:crypto");

const {
  matchesLookupIdentity
} = require("../services/botclapEventTransportIdentity");

const { connectDatabase } = require("../config/database");

const {
  bindNotificationSettings
} = require("../services/botclapNotificationCredentialService");

const Order = require("../models/Order");
const Customer = require("../models/Customer");
const Settings = require("../models/BotClapIntegration");
const Outbox = require("../models/BotClapEventOutbox");

const {
  dispatchAllowed
} = require("../services/botclapEventPolicy");

const {
  resolveNotification
} = require("../services/botclapOrderNotificationResolver");

const TYPES = new Set([
  "order.confirmed",
  "payment.confirmed",
  "order.shipped",
  "order.delivered"
]);

function validSecret(actual, expected) {
  if (
    typeof expected !== "string" ||
    !/^[a-f0-9]{64}$/.test(expected) ||
    typeof actual !== "string"
  ) return false;

  const a = Buffer.from(actual);
  const b = Buffer.from("Bearer " + expected);

  return a.length === b.length &&
    crypto.timingSafeEqual(a, b);
}

function validInput(input) {
  if (
    !input ||
    typeof input !== "object" ||
    Array.isArray(input)
  ) return false;

  const v2 = Object.hasOwn(input, "version");

  if (
    v2 &&
    (
      input.version !== 2 ||
      !TYPES.has(input.eventType)
    )
  ) return false;

  const keys = [
    "integrationId",
    "clientId",
    "wabaId",
    "eventId",
    ...(v2 ? ["version", "eventType"] : [])
  ];

  return Boolean(
    input &&
    typeof input === "object" &&
    !Array.isArray(input) &&
    Object.keys(input).length === keys.length &&
    keys.every(k =>
      Object.hasOwn(input, k) &&
      (
        k === "version"
          ? input[k] === 2
          : typeof input[k] === "string"
      )
    ) &&
    /^[a-f0-9]{24}$/.test(input.integrationId) &&
    /^[a-f0-9]{24}$/.test(input.clientId) &&
    /^[0-9]{5,30}$/.test(input.wabaId) &&
    /^[a-f0-9]{64}$/.test(input.eventId)
  );
}

function tenantAllowed(input, env) {
  return (
    input.integrationId ===
      env.BOTCLAP_NOTIFICATION_INTEGRATION_ID &&
    input.clientId ===
      env.BOTCLAP_NOTIFICATION_CLIENT_ID &&
    input.wabaId ===
      env.BOTCLAP_NOTIFICATION_WABA_ID
  );
}

function eventAllowed(event, settings, input, env) {
  if (
    !event ||
    !matchesLookupIdentity(event, input, env) ||
    (
      input.version === 2 &&
      (
        env.BOTCLAP_EVENT_V2_LOOKUP_ENABLED !== "true" ||
        input.eventType !== event.eventType ||
        input.eventId === String(event._id)
      )
    ) ||
    !TYPES.has(event.eventType) ||
    event.occurrence !== "initial" ||
    event.status !== "accepted" ||
    !/^[a-f0-9]{24}$/.test(event.entityId || "") ||
    !Number.isSafeInteger(event.integrationRevision) ||
    String(event.integrationRevision) !==
      env.BOTCLAP_NOTIFICATION_APPROVED_REVISION ||
    !dispatchAllowed(settings, event)
  ) return false;

  const occurred = new Date(event.occurredAt).getTime();

  if (
    !Number.isFinite(occurred) ||
    occurred > Date.now() ||
    Date.now() - occurred > 86400000
  ) return false;

  return true;
}

function createHandler({
  OrderModel = Order,
  CustomerModel = Customer,
  SettingsModel = Settings,
  OutboxModel = Outbox,
  env = process.env,
  ensureDatabase = connectDatabase
} = {}) {
  return async function handler(req, res) {
    res.set("Cache-Control", "no-store");

    const deny = (status, code) =>
      res.status(status).json({
        success: status === 200,
        authorized: false,
        code
      });

    try {
      if (
        env.BOTCLAP_NOTIFICATION_LOOKUP_ENABLED !== "true"
      ) return deny(503, "LOOKUP_DISABLED");

      if (!validSecret(
        req.get("Authorization"),
        env.BOTCLAP_NOTIFICATION_SHARED_SECRET
      )) return deny(401, "UNAUTHORIZED");

      if (!req.is("application/json")) {
        return deny(415, "INVALID_CONTENT_TYPE");
      }

      const input = req.body;

      if (!validInput(input)) {
        return deny(400, "INVALID_REQUEST");
      }

      if (!tenantAllowed(input, env)) {
        return deny(403, "TENANT_MISMATCH");
      }

      if (
        input.version === 2 &&
        env.BOTCLAP_EVENT_V2_LOOKUP_ENABLED !== "true"
      ) {
        return deny(503, "V2_LOOKUP_DISABLED");
      }

      // Production requests must initialize the lazy database connection.
      if (OutboxModel === Outbox) {
        await ensureDatabase();
      }

      let event = await OutboxModel
        .findById(input.eventId)
        .maxTimeMS(3000)
        .lean();

      if (
        !event &&
        env.BOTCLAP_EVENT_V2_LOOKUP_ENABLED === "true"
      ) {
        const {
          createIndexedEventLookup
        } = require("../services/botclapIndexedEventLookup");

        event = await createIndexedEventLookup({
          AliasModel: require("../models/BotClapEventTransportAlias"),
          OutboxModel,
          env
        }).resolve(input);
      }

      const settings = await bindNotificationSettings(
        await SettingsModel
          .findById("store")
          .select("+credential")
          .maxTimeMS(3000)
          .lean(),
        env
      );

      if (!settings) {
        return deny(503, "CREDENTIAL_BINDING_UNAVAILABLE");
      }

      if (
        event &&
        ["pending", "processing", "retry"].includes(event.status)
      ) return deny(409, "EVENT_NOT_READY");

      if (!eventAllowed(event, settings, input, env)) {
        return deny(200, "EVENT_NOT_ELIGIBLE");
      }

      const order = await OrderModel
        .findById(event.entityId)
        .select(
          "customerId paymentStatus status currency " +
          "totalPayable orderNumber deliveryAddress " +
          "shipment confirmedAt whatsappOrderUpdates"
        )
        .maxTimeMS(3000)
        .lean();

      if (!order?.customerId) {
        return deny(200, "VERIFIED_CUSTOMER_REQUIRED");
      }

      const eventDate =
        event.eventType === "order.shipped"
          ? order.shipment?.shippedAt
          : event.eventType === "order.delivered"
            ? order.shipment?.deliveredAt
            : order.confirmedAt;

      if (
        !eventDate ||
        new Date(eventDate).getTime() !==
          new Date(event.occurredAt).getTime()
      ) return deny(200, "EVENT_DATE_MISMATCH");

      const customer = await CustomerModel
        .findById(order.customerId)
        .select(
          "role isActive phoneNumber " +
          "+verifiedPhoneNumber +phoneVerifiedAt"
        )
        .maxTimeMS(3000)
        .lean();

      const notification = resolveNotification(
        event, order, customer, true
      );

      if (!notification) {
        return deny(200, "NOTIFICATION_NOT_ELIGIBLE");
      }

      // Recheck integration before returning customer data.
      const latest = await bindNotificationSettings(
        await SettingsModel
          .findById("store")
          .select("+credential")
          .maxTimeMS(3000)
          .lean(),
        env
      );

      if (!latest) {
        return deny(503, "CREDENTIAL_BINDING_UNAVAILABLE");
      }

      if (
        env.BOTCLAP_NOTIFICATION_LOOKUP_ENABLED !== "true" ||
        !eventAllowed(event, latest, input, env)
      ) return deny(200, "AUTHORIZATION_CHANGED");

      return res.status(200).json({
        success: true,
        authorized: true,
        ...(input.version === 2 ? {
          version: 2,
          integrationId: input.integrationId,
          clientId: input.clientId,
          wabaId: input.wabaId
        } : {}),
        eventId: input.eventId,
        notification
      });

    } catch (error) {
      // Never log credentials, customer data or raw database errors.
      console.error("BOTCLAP_NOTIFICATION_LOOKUP_FAILED", {
        name: error?.name || "Error",
        code: typeof error?.code === "number" ? error.code : null
      });

      return deny(503, "LOOKUP_UNAVAILABLE");
    }
  };
}

const router = express.Router();

const notificationOwnership =
  require("../services/botclapNotificationOwnership")
    .createOwnershipHandler();

router.post(
  "/resolve",
  express.json({limit: "8kb"}),
  (req, res, next) => {
    if (
      req.body &&
      typeof req.body === "object" &&
      Object.hasOwn(req.body, "protocol")
    ) {
      return notificationOwnership(req, res);
    }

    return next();
  },
  createHandler()
);

module.exports = router;
module.exports.createHandler = createHandler;
module.exports.validSecret = validSecret;
module.exports.validInput = validInput;
module.exports.tenantAllowed = tenantAllowed;
module.exports.eventAllowed = eventAllowed;
