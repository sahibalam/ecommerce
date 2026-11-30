"use strict";

function evaluateProcessingAuthorization(
  customer,
  authorization,
  options = {}
) {
  const denied = reason => ({
    authorized: false,
    purchaseHistoryAuthorized: false,
    marketingAuthorized: false,
    reason
  });

  if (authorization?.enabled !== true) {
    return denied("CRM_PROCESSING_DISABLED");
  }

  if (
    typeof authorization.policyVersion !== "string" ||
    !authorization.policyVersion.trim() ||
    typeof authorization.approvalReference !== "string" ||
    !authorization.approvalReference.trim()
  ) {
    return denied("CRM_AUTHORIZATION_INCOMPLETE");
  }

  const approvedAt = new Date(
    authorization.approvedAt || ""
  );

  if (
    !Number.isFinite(approvedAt.getTime()) ||
    approvedAt.getTime() > Date.now()
  ) {
    return denied("INVALID_AUTHORIZATION_DATE");
  }

  if (
    !customer ||
    customer.isActive !== true ||
    customer.role !== "customer"
  ) {
    return denied("CUSTOMER_NOT_ELIGIBLE");
  }

  // Do not treat legacy false defaults as permission.
  // Explicit withdrawals must remain effective.

  const consent = customer.communicationConsent;

  if (
    options.existingOptOut === true ||
    customer.crmProcessingOptOut === true ||
    (
      consent?.crmConsent === false &&
      consent?.updatedAt
    )
  ) {
    return denied("CUSTOMER_PROCESSING_WITHDRAWN");
  }

  // Require a completed withdrawal check.

  if (options.withdrawalChecked !== true) {
    return denied("WITHDRAWAL_CHECK_REQUIRED");
  }

  const {
    evaluateCustomer
  } = require("./botclapCrmEligibilityService");

  const eligibility = evaluateCustomer(customer, {
    dataSharingAuthorized: true,
    existingOptOut: false
  });

  if (!eligibility.eligible) {
    return denied(eligibility.reason);
  }

  return {
    authorized: true,
    phoneNumber: eligibility.phoneNumber,
    authorizationType: "service_provider_processing",
    policyVersion: authorization.policyVersion,
    approvalReference: authorization.approvalReference,
    approvedAt: approvedAt.toISOString(),

    purchaseHistoryAuthorized:
      authorization.purchaseHistoryAuthorized === true,

    marketingAuthorized: false
  };
}

module.exports = {
  evaluateProcessingAuthorization
};
