"use strict";

const express = require("express");
const crypto = require("node:crypto");

const Customer = require("../models/Customer");
const Order = require("../models/Order");
const Settings = require("../models/BotClapIntegration");

const { connectDatabase } = require("../config/database");

const {
  bindNotificationSettings
} = require("../services/botclapNotificationCredentialService");

const {
  getTrackingApproval,
  sameTrackingApproval
} = require("../services/botclapTrackingProcessingAuthorization");

const { createDistributedRateLimiter } = require(
  "../services/botclapTrackingDistributedRateLimit"
);

const distributedRateLimiter = createDistributedRateLimiter();

const {
  getOwnerAuthorization,
  sameOwnerAuthorization
} = require("../services/botclapTrackingOwnerAuthorization");

const router = express.Router();

function validSecret(actual, expected) {
  if (
    typeof actual !== "string" ||
    !/^[a-f0-9]{64}$/.test(expected || "")
  ) return false;

  const a = Buffer.from(actual);
  const b = Buffer.from("Bearer " + expected);

  return a.length === b.length &&
    crypto.timingSafeEqual(a, b);
}

function validInput(input, action) {
  if (!input || typeof input !== "object" ||
      Array.isArray(input)) return false;

  const keys = [
    "integrationId",
    "clientId",
    "wabaId",
    "phoneNumber"
  ];

  if (action === "details") keys.push("orderId");

  return Object.keys(input).length === keys.length &&
    keys.every(k =>
      Object.hasOwn(input, k) &&
      typeof input[k] === "string"
    ) &&
    /^[a-f0-9]{24}$/.test(input.integrationId) &&
    /^[a-f0-9]{24}$/.test(input.clientId) &&
    /^[0-9]{5,30}$/.test(input.wabaId) &&
    /^91[6-9][0-9]{9}$/.test(input.phoneNumber) &&
    (action !== "details" ||
      /^[a-f0-9]{24}$/.test(input.orderId));
}

function tenantAllowed(input, env) {
  return input.integrationId ===
      env.BOTCLAP_TRACKING_INTEGRATION_ID &&
    input.clientId ===
      env.BOTCLAP_TRACKING_CLIENT_ID &&
    input.wabaId ===
      env.BOTCLAP_TRACKING_WABA_ID;
}

function recipientAllowed(phone, env) {
  if (env.BOTCLAP_TRACKING_TEST_MODE === "false") {
    return true;
  }

  return env.BOTCLAP_TRACKING_TEST_MODE === "true" &&
    /^91[6-9][0-9]{9}$/.test(
      env.BOTCLAP_TRACKING_TEST_RECIPIENT || ""
    ) &&
    phone === env.BOTCLAP_TRACKING_TEST_RECIPIENT;
}

function ownerMode(env) {
  return env.BOTCLAP_TRACKING_AUTHORIZATION_MODE === "owner_v1";
}

async function loadBinding(env) {
  const settings = await Settings.findById("store")
    .select("+credential")
    .maxTimeMS(3000)
    .lean();

  if (
    settings?.enabled !== true ||
    settings.connectionStatus !== "connected"
  ) return null;

  // Separate tracking approval without modifying
  // existing notification environment values.
  const bound = ownerMode(env) || await bindNotificationSettings(settings, {
    BOTCLAP_NOTIFICATION_APPROVED_REVISION:
      env.BOTCLAP_TRACKING_APPROVED_REVISION,
    BOTCLAP_NOTIFICATION_APPROVED_KEY_SHA256:
      env.BOTCLAP_TRACKING_APPROVED_KEY_SHA256
  });

  if (!bound) return null;

  const ownerAuthorization =
    getOwnerAuthorization(settings);

  if (!ownerAuthorization) return null;

  return {
    revision: settings.revision,
    ownerAuthorization
  };
}

// Phase 13G: Approved tracking URL hosts
function safeTrackingUrl(value, env = process.env) {
  if (
    typeof value !== "string" ||
    !value ||
    value.length > 500 ||
    /[\x00-\x20\x7f\\]/.test(value) ||
    !/^https:\/\//i.test(value)
  ) return null;

  const allowedHosts = new Set(
    String(env.BOTCLAP_TRACKING_ALLOWED_HOSTS || "")
      .split(",")
      .map(host => host.trim().toLowerCase())
      .filter(Boolean)
  );

  if (!allowedHosts.size) return null;

  try {
    const url = new URL(value);
    const host = url.hostname.toLowerCase();

    if (
      url.protocol !== "https:" ||
      url.username ||
      url.password ||
      url.port ||
      !host.includes(".") ||
      host.endsWith(".") ||
      host.endsWith(".local") ||
      host.endsWith(".localhost") ||
      require("node:net").isIP(host) ||
      !allowedHosts.has(host) ||
      url.href.length > 500
    ) return null;

    return url.href;
  } catch {
    return null;
  }
}

function presentOrder(order, env = process.env) {
  const statuses = [
    "confirmed", "processing", "packed",
    "shipped", "delivered", "cancelled"
  ];

  if (
    !statuses.includes(order.status) ||
    !["paid", "refunded"].includes(order.paymentStatus) ||
    order.currency !== "INR" ||
    !Number.isSafeInteger(order.totalPayable) ||
    order.totalPayable < 0
  ) return null;

  return {
    orderId: String(order._id),
    orderNumber: order.orderNumber,
    orderStatus: order.status,
    paymentStatus: order.paymentStatus,
    totalPayablePaise: order.totalPayable,
    currency: order.currency,
    createdAt: order.createdAt,
    shipment: ["shipped", "delivered"].includes(order.status)
      ? {
          courier: order.shipment?.courier || null,
          awbNumber: order.shipment?.awbNumber || null,
          trackingUrl: safeTrackingUrl(
            order.shipment?.trackingUrl,
            env
          ),
          shippedAt: order.shipment?.shippedAt || null,
          deliveredAt: order.shipment?.deliveredAt || null
        }
      : null
  };
}

function createHandler(action, {
  env = process.env,
  ensureDatabase = connectDatabase,
  binding = loadBinding,
  rateLimiter = distributedRateLimiter,
  CustomerModel = Customer,
  OrderModel = Order
} = {}) {
  return async function handler(req, res) {
    res.set("Cache-Control", "no-store");

    const deny = (status, code) =>
      res.status(status).json({
        success: false,
        authorized: false,
        code
      });

    try {
      if (env.BOTCLAP_TRACKING_ENABLED !== "true") {
        return deny(503, "TRACKING_DISABLED");
      }

      if (!validSecret(
        req.get("Authorization"),
        env.BOTCLAP_TRACKING_SHARED_SECRET
      )) return deny(401, "UNAUTHORIZED");

      if (!req.is("application/json")) {
        return deny(415, "INVALID_CONTENT_TYPE");
      }

      const input = req.body;

      if (!validInput(input, action)) {
        return deny(400, "INVALID_REQUEST");
      }

      if (!tenantAllowed(input, env) ||
          !recipientAllowed(input.phoneNumber, env)) {
        return deny(403, "ACCESS_DENIED");
      }

      const mode = ownerMode(env);
      const initialApproval = mode ? null : getTrackingApproval(input, env);
      const approvalStillValid = () => ownerMode(env) === mode &&
        env.BOTCLAP_TRACKING_ENABLED === "true" &&
        (mode || sameTrackingApproval(initialApproval, getTrackingApproval(input, env)));

      if (!mode && !initialApproval) {
        return deny(403, "TRACKING_PROCESSING_NOT_APPROVED");
      }

      await ensureDatabase();

      const rate = await rateLimiter(input);

      if (!rate || rate.unavailable) {
        return deny(503, "TRACKING_UNAVAILABLE");
      }

      if (rate.allowed !== true) {
        if (Number.isSafeInteger(rate.retryAfter) &&
            rate.retryAfter >= 1 && rate.retryAfter <= 60) {
          res.set("Retry-After", String(rate.retryAfter));
        }

        return deny(429, "TRACKING_RATE_LIMIT");
      }

      const initialBinding = await binding(env);

      if (!initialBinding ||
          !initialBinding.ownerAuthorization ||
          !tenantAllowed(initialBinding.ownerAuthorization, env) ||
          (!mode && String(initialBinding.revision) !== initialApproval.revision)) {
        return deny(503, "TRACKING_BINDING_UNAVAILABLE");
      }

      if (!approvalStillValid()) return deny(403, "ACCESS_DENIED");

      const phone = "+" + input.phoneNumber;

      const customerFilter = {
        role: "customer",
        isActive: true,
        phoneNumber: phone,
        verifiedPhoneNumber: phone,
        phoneVerifiedAt: {
          $gt: new Date(0),
          $lte: new Date()
        }
      };

      const customers = await CustomerModel
        .find(customerFilter)
        .select("_id")
        .limit(2)
        .maxTimeMS(3000)
        .lean();

      if (customers.length !== 1) {
        return deny(403, "ACCESS_DENIED");
      }

      const customerId = customers[0]._id;

      const filter = {
        customerId,
        "deliveryAddress.phoneNumber": phone
      };

      if (action === "details") {
        filter._id = input.orderId;
      }

      const orders = await OrderModel.find(filter)
        .select(
          "_id orderNumber status paymentStatus " +
          "totalPayable currency createdAt " +
          "shipment.courier shipment.awbNumber " +
          "shipment.trackingUrl shipment.shippedAt " +
          "shipment.deliveredAt"
        )
        .sort({ createdAt: -1, _id: -1 })
        .limit(action === "orders" ? 10 : 1)
        .maxTimeMS(3000)
        .lean();

      const currentBinding = await binding(env);

      if (!currentBinding ||
          !sameOwnerAuthorization(
            initialBinding.ownerAuthorization,
            currentBinding.ownerAuthorization
          ) ||
          (!mode && String(currentBinding.revision) !== initialApproval.revision) ||
          !approvalStillValid()) return deny(403, "ACCESS_DENIED");

      const currentCustomers = await CustomerModel.find({
        ...customerFilter,
        phoneVerifiedAt: {
          $gt: new Date(0),
          $lte: new Date()
        }
      }).select("_id").limit(2).maxTimeMS(3000).lean();

      if (
        currentCustomers.length !== 1 ||
        String(currentCustomers[0]._id) !== String(customerId) ||
        !tenantAllowed(input, env) ||
        !recipientAllowed(input.phoneNumber, env) ||
        !validSecret(req.get("Authorization"),
          env.BOTCLAP_TRACKING_SHARED_SECRET) ||
        !approvalStillValid()
      ) return deny(403, "ACCESS_DENIED");

      const finalBinding = await binding(env);
      if (!finalBinding || !sameOwnerAuthorization(
        initialBinding.ownerAuthorization, finalBinding.ownerAuthorization
      ) || !approvalStillValid() ||
        !tenantAllowed(input, env) || !recipientAllowed(input.phoneNumber, env) ||
        !validSecret(req.get("Authorization"), env.BOTCLAP_TRACKING_SHARED_SECRET))
        return deny(403, "ACCESS_DENIED");

      const result = orders.map(order => presentOrder(order, env));

      if (result.some(order => !order)) {
        return deny(503, "TRACKING_UNAVAILABLE");
      }

      if (action === "details" && !result.length) {
        return deny(404, "ORDER_NOT_FOUND");
      }

      return res.json({
        success: true,
        authorized: true,
        orders: result
      });

    } catch (error) {
      console.error("BOTCLAP_TRACKING_FAILED", {
        name: error?.name || "Error"
      });

      return deny(503, "TRACKING_UNAVAILABLE");
    }
  };
}

const { createUniversalHandler } = require("../services/botclapTrackingUniversal");
router.post("/universal", require("../middlewares/botclapTrackingRequestGuard"), express.json({limit:"8kb",strict:true,inflate:false}), createUniversalHandler({createHandler}));

for (const action of ["latest", "orders", "details"]) {
  router.post(
    "/" + action,
    express.json({ limit: "8kb" }),
    createHandler(action)
  );
}

module.exports = router;
module.exports.createHandler = createHandler;
module.exports.validSecret = validSecret;
module.exports.validInput = validInput;
module.exports.tenantAllowed = tenantAllowed;
module.exports.recipientAllowed = recipientAllowed;
module.exports.presentOrder = presentOrder;
module.exports.safeTrackingUrl = safeTrackingUrl;
