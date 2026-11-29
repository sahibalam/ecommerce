const { createHash } = require("node:crypto");

const Event = require("../models/PaymentWebhookEvent");
const CatalogError = require("../utils/catalogError");

const {
  verifyWebhookSignature
} = require("./webhookSignature");

async function receiveWebhook(rawBody, signature, eventId) {
  const secret = process.env.RAZORPAY_WEBHOOK_SECRET;

  if (!secret || secret.length < 16) {
    throw new CatalogError(
      503,
      "WEBHOOK_NOT_CONFIGURED",
      "Webhook unavailable"
    );
  }

  if (!verifyWebhookSignature(
    rawBody,
    signature,
    secret
  )) {
    throw new CatalogError(
      400,
      "INVALID_WEBHOOK_SIGNATURE",
      "Invalid webhook signature"
    );
  }

  if (
    typeof eventId !== "string" ||
    !/^[a-zA-Z0-9_-]{1,200}$/.test(eventId)
  ) {
    throw new CatalogError(
      400,
      "INVALID_WEBHOOK_EVENT_ID",
      "Invalid webhook event"
    );
  }

  let payload;

  try {
    payload = JSON.parse(rawBody.toString("utf8"));
  } catch {
    throw new CatalogError(
      400,
      "INVALID_WEBHOOK_BODY",
      "Invalid webhook body"
    );
  }

  if (
    typeof payload?.event !== "string" ||
    payload.event.length > 100
  ) {
    throw new CatalogError(
      400,
      "INVALID_WEBHOOK_EVENT",
      "Invalid webhook event"
    );
  }

  const hash = createHash("sha256")
    .update(rawBody)
    .digest("hex");

  const entity = payload.payload?.payment?.entity;
  const order = payload.payload?.order?.entity;

  const supported = [
    "payment.authorized",
    "payment.captured",
    "payment.failed",
    "order.paid",
    "refund.created",
    "refund.processed",
    "refund.failed"
  ].includes(payload.event);

  const refund = payload.payload?.refund?.entity;

  try {
    await Event.create({
      eventId,
      eventType: payload.event,
      payloadHash: hash,
      razorpayOrderId:
        entity?.order_id || order?.id || null,
      razorpayPaymentId:
        entity?.id || refund?.payment_id || null,
      status: supported ? "pending" : "ignored"
    });

    return { received: true, duplicate: false };

  } catch (error) {
    if (error.code !== 11000) throw error;

    const existing = await Event.findOne({
      eventId
    }).lean();

    if (!existing || existing.payloadHash !== hash) {
      throw new CatalogError(
        409,
        "WEBHOOK_EVENT_CONFLICT",
        "Webhook event conflict"
      );
    }

    return { received: true, duplicate: true };
  }
}

module.exports = { receiveWebhook };
