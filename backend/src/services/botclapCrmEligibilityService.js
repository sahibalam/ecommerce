"use strict";

function normalizePhone(value) {
  if (typeof value !== "string") return "";

  const phone = value.trim().replace(/^\+/, "");

  return /^[1-9]\d{7,14}$/.test(phone)
    ? phone
    : "";
}

function evaluateCustomer(customer, options = {}) {
  if (!customer || customer.isActive !== true) {
    return {
      eligible: false,
      reason: "CUSTOMER_UNAVAILABLE"
    };
  }

  const phone = normalizePhone(customer.phoneNumber);

  if (!phone) {
    return {
      eligible: false,
      reason: "INVALID_OR_MISSING_PHONE"
    };
  }

  if (phone === "16505550101") {
    return {
      eligible: false,
      reason: "TEST_PHONE_NOT_ALLOWED"
    };
  }

  const verifiedPhone = normalizePhone(
    customer.verifiedPhoneNumber
  );

  const verifiedAt = customer.phoneVerifiedAt;

  if (
    verifiedPhone !== phone ||
    !(verifiedAt instanceof Date) ||
    !Number.isFinite(verifiedAt.getTime()) ||
    verifiedAt.getTime() > Date.now()
  ) {
    return {
      eligible: false,
      reason: "PHONE_OWNERSHIP_UNVERIFIED"
    };
  }

  if (
    options.dataSharingAuthorized !== true ||
    options.existingOptOut === true
  ) {
    return {
      eligible: false,
      reason: "DATA_SHARING_NOT_AUTHORIZED"
    };
  }

  return {
    eligible: true,
    phoneNumber: phone,
    marketingAuthorized: false
  };
}

module.exports = {
  normalizePhone,
  evaluateCustomer
};
