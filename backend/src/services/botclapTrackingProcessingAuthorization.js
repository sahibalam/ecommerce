"use strict";

const PURPOSE = "customer_requested_order_tracking";

function validTimestamp(value) {
  if (
    typeof value !== "string" ||
    !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/
      .test(value)
  ) return NaN;

  const timestamp = Date.parse(value);

  if (!Number.isFinite(timestamp)) return NaN;

  const canonical = value.includes(".")
    ? value
    : value.replace("Z", ".000Z");

  return new Date(timestamp).toISOString() === canonical
    ? timestamp
    : NaN;
}

function validReference(value) {
  return typeof value === "string" &&
    value.trim().length > 0 &&
    value.length <= 200 &&
    !/[\x00-\x1f\x7f]/.test(value);
}

function getTrackingApproval(
  input,
  env = process.env,
  now = Date.now()
) {
  if (
    env.BOTCLAP_TRACKING_ENABLED !== "true" ||
    env.BOTCLAP_TRACKING_PROCESSING_APPROVED !== "true" ||
    env.BOTCLAP_TRACKING_APPROVED_PURPOSE !== PURPOSE
  ) return null;

  if (
    !input ||
    typeof input.integrationId !== "string" ||
    typeof input.clientId !== "string" ||
    typeof input.wabaId !== "string" ||
    !/^[a-f0-9]{24}$/.test(input.integrationId) ||
    !/^[a-f0-9]{24}$/.test(input.clientId) ||
    !/^[0-9]{5,30}$/.test(input.wabaId)
  ) return null;

  if (
    input.integrationId !==
      env.BOTCLAP_TRACKING_APPROVED_INTEGRATION_ID ||
    input.clientId !==
      env.BOTCLAP_TRACKING_APPROVED_CLIENT_ID ||
    input.wabaId !==
      env.BOTCLAP_TRACKING_APPROVED_WABA_ID ||
    input.integrationId !==
      env.BOTCLAP_TRACKING_INTEGRATION_ID ||
    input.clientId !==
      env.BOTCLAP_TRACKING_CLIENT_ID ||
    input.wabaId !==
      env.BOTCLAP_TRACKING_WABA_ID
  ) return null;

  const approvedAt = validTimestamp(
    env.BOTCLAP_TRACKING_PROCESSING_APPROVED_AT
  );

  const expiresAt = validTimestamp(
    env.BOTCLAP_TRACKING_PROCESSING_EXPIRES_AT
  );

  if (
    !Number.isFinite(now) ||
    !Number.isFinite(approvedAt) ||
    !Number.isFinite(expiresAt) ||
    approvedAt <= 0 ||
    approvedAt > now ||
    expiresAt <= now ||
    expiresAt <= approvedAt
  ) return null;

  const policyVersion =
    env.BOTCLAP_TRACKING_POLICY_VERSION;

  const approvalReference =
    env.BOTCLAP_TRACKING_APPROVAL_REFERENCE;

  if (
    !validReference(policyVersion) ||
    !validReference(approvalReference)
  ) return null;

  const revision =
    env.BOTCLAP_TRACKING_APPROVED_REVISION;

  const fingerprint =
    env.BOTCLAP_TRACKING_APPROVED_KEY_SHA256;

  if (
    typeof revision !== "string" ||
    !/^(0|[1-9]\d*)$/.test(revision) ||
    !Number.isSafeInteger(Number(revision)) ||
    typeof fingerprint !== "string" ||
    !/^[a-f0-9]{64}$/.test(fingerprint)
  ) return null;

  return Object.freeze({
    purpose: PURPOSE,
    integrationId: input.integrationId,
    clientId: input.clientId,
    wabaId: input.wabaId,
    approvedAt,
    expiresAt,
    policyVersion,
    approvalReference,
    revision,
    fingerprint
  });
}

function sameTrackingApproval(first, current) {
  if (!first || !current) return false;

  const keys = [
    "purpose",
    "integrationId",
    "clientId",
    "wabaId",
    "approvedAt",
    "expiresAt",
    "policyVersion",
    "approvalReference",
    "revision",
    "fingerprint"
  ];

  return keys.every(key =>
    Object.hasOwn(first, key) &&
    Object.hasOwn(current, key) &&
    first[key] === current[key]
  );
}

module.exports = {
  PURPOSE,
  getTrackingApproval,
  sameTrackingApproval
};
