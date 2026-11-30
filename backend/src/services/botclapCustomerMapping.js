"use strict";

const {
  evaluateCustomer
} = require("./botclapCrmEligibilityService");

const {
  customerSyncSchema
} = require("../validators/botclapCustomerValidation");

function normalizePhone(value) {
  if (typeof value !== "string") return "";

  const phone = value.trim().replace(/^\+/, "");

  if (
    phone.length < 8 ||
    phone.length > 15 ||
    !/^[1-9]/.test(phone) ||
    /\D/.test(phone)
  ) return "";

  return phone;
}

function buildPayload(data, consent) {
  if (consent?.crmConsent !== true) {
    return {
      eligible: false,
      reason: "CRM_CONSENT_REQUIRED"
    };
  }

  const phoneNumber = normalizePhone(data.phoneNumber);

  if (!phoneNumber) {
    return {
      eligible: false,
      reason: "INVALID_OR_MISSING_PHONE"
    };
  }

  const parsed = customerSyncSchema.safeParse({
    version: 1,
    customerType: data.customerType,
    referenceId: String(data.referenceId || ""),
    name: data.name,
    phoneNumber,
    email: data.email,
    city: data.city || "",
    state: data.state || "",
    crmConsent: true,
    marketingConsent: consent.marketingConsent === true,
    consentRecordedAt:
      consent.recordedAt instanceof Date &&
      Number.isFinite(consent.recordedAt.getTime())
        ? consent.recordedAt.toISOString()
        : consent.recordedAt,
    source: "ecommerce"
  });

  if (!parsed.success) {
    return {
      eligible: false,
      reason: "INVALID_CUSTOMER_DATA"
    };
  }

  return {
    eligible: true,
    payload: parsed.data
  };
}

function mapRegisteredCustomer(customer, consent) {
  const eligibility = evaluateCustomer(customer, {
    dataSharingAuthorized: consent?.crmConsent === true
  });

  if (!eligibility.eligible) {
    return eligibility;
  }

  return buildPayload({
    customerType: "registered",
    referenceId: customer._id,
    name: [
      customer.firstName,
      customer.lastName
    ].filter(Boolean).join(" "),
    phoneNumber: customer.phoneNumber,
    email: customer.email
  }, consent);
}

function mapGuestCustomer(order, consent) {
  if (
    !order ||
    order.customerId ||
    order.paymentStatus !== "paid" ||
    order.status === "cancelled"
  ) {
    return {
      eligible: false,
      reason: "GUEST_ORDER_NOT_ELIGIBLE"
    };
  }

  const address = order.deliveryAddress || {};

  return buildPayload({
    customerType: "guest",
    referenceId: order._id,
    name: address.recipientName,
    phoneNumber: address.phoneNumber,
    email: order.email,
    city: address.city,
    state: address.state
  }, consent);
}

module.exports = {
  normalizePhone,
  mapRegisteredCustomer,
  mapGuestCustomer
};
