"use strict";

const crypto = require("node:crypto");

const {
  validateEndpoint
} = require("./ecommerceEndpointSecurityService");

const PROTOCOL = "botclap-endpoint-verification-v1";
const CHALLENGE_TTL_MS = 120000;

const OBJECT_ID = /^[a-f0-9]{24}$/;
const BUSINESS_ID = /^[0-9]{5,30}$/;
const HEX_64 = /^[a-f0-9]{64}$/;

const FIELDS = Object.freeze([
  "protocol",
  "integrationKeyId",
  "botclapClientId",
  "wabaId",
  "phoneNumberId",
  "purpose",
  "endpoint",
  "nonce",
  "issuedAt",
  "expiresAt"
]);

function validString(value, pattern) {
  return (
    typeof value === "string" &&
    pattern.test(value)
  );
}

function validateContext(context) {
  if (
    !context ||
    !validString(context.integrationKeyId, OBJECT_ID) ||
    !validString(context.botclapClientId, OBJECT_ID) ||
    !validString(context.wabaId, BUSINESS_ID) ||
    !validString(context.phoneNumberId, BUSINESS_ID) ||
    !["tracking", "notifications"].includes(context.purpose)
  ) {
    throw new Error("INVALID_VERIFICATION_CONTEXT");
  }

  return {
    integrationKeyId: context.integrationKeyId,
    botclapClientId: context.botclapClientId,
    wabaId: context.wabaId,
    phoneNumberId: context.phoneNumberId,
    purpose: context.purpose,
    endpoint: validateEndpoint(context.endpoint).url
  };
}

function validateTime(now) {
  if (
    !Number.isSafeInteger(now) ||
    now <= 0 ||
    now > Number.MAX_SAFE_INTEGER - CHALLENGE_TTL_MS
  ) {
    throw new Error("INVALID_VERIFICATION_TIME");
  }
}

function createChallenge(context, now = Date.now()) {
  validateTime(now);

  return Object.freeze({
    protocol: PROTOCOL,
    ...validateContext(context),
    nonce: crypto.randomBytes(32).toString("hex"),
    issuedAt: now,
    expiresAt: now + CHALLENGE_TTL_MS
  });
}

function validateChallenge(challenge, now) {
  validateTime(now);

  if (
    !challenge ||
    typeof challenge !== "object" ||
    Array.isArray(challenge) ||
    Object.keys(challenge).length !== FIELDS.length ||
    !FIELDS.every(field =>
      Object.prototype.hasOwnProperty.call(challenge, field)
    ) ||
    challenge.protocol !== PROTOCOL ||
    !validString(challenge.nonce, HEX_64) ||
    !Number.isSafeInteger(challenge.issuedAt) ||
    !Number.isSafeInteger(challenge.expiresAt) ||
    challenge.issuedAt <= 0 ||
    challenge.issuedAt > now ||
    challenge.expiresAt <= now ||
    challenge.expiresAt - challenge.issuedAt !== CHALLENGE_TTL_MS
  ) {
    throw new Error("INVALID_OR_EXPIRED_CHALLENGE");
  }

  const context = validateContext(challenge);

  if (context.endpoint !== challenge.endpoint) {
    throw new Error("NON_CANONICAL_ENDPOINT");
  }
}

function canonicalChallenge(challenge) {
  return Buffer.from(
    JSON.stringify(
      FIELDS.map(field => challenge[field])
    ),
    "utf8"
  );
}

function calculateSignature(challenge, secret) {
  if (!validString(secret, HEX_64)) {
    throw new Error("INVALID_VERIFICATION_SECRET");
  }

  const key = Buffer.from(secret, "hex");

  try {
    return crypto
      .createHmac("sha256", key)
      .update(canonicalChallenge(challenge))
      .digest("hex");
  } finally {
    key.fill(0);
  }
}

// Reference implementation for a connected store.
// The store must independently verify its configured
// tenant identity and endpoint before signing.

function createProof(
  challenge,
  expectedContext,
  secret,
  now = Date.now()
) {
  validateChallenge(challenge, now);

  const context = validateContext(expectedContext);

  for (const field of Object.keys(context)) {
    if (context[field] !== challenge[field]) {
      throw new Error("VERIFICATION_CONTEXT_MISMATCH");
    }
  }

  return Object.freeze({
    protocol: PROTOCOL,
    nonce: challenge.nonce,
    signature: calculateSignature(challenge, secret)
  });
}

function verifyProof(
  challenge,
  proof,
  expectedContext,
  secret,
  now = Date.now()
) {
  try {
    validateChallenge(challenge, now);

    const context = validateContext(expectedContext);

    for (const field of Object.keys(context)) {
      if (context[field] !== challenge[field]) {
        return false;
      }
    }

    if (
      !proof ||
      typeof proof !== "object" ||
      Array.isArray(proof) ||
      Object.keys(proof).length !== 3 ||
      !["protocol", "nonce", "signature"].every(field =>
        Object.prototype.hasOwnProperty.call(proof, field)
      ) ||
      proof.protocol !== PROTOCOL ||
      proof.nonce !== challenge.nonce ||
      !validString(proof.signature, HEX_64)
    ) {
      return false;
    }

    const expected = calculateSignature(
      challenge,
      secret
    );

    return crypto.timingSafeEqual(
      Buffer.from(expected, "hex"),
      Buffer.from(proof.signature, "hex")
    );

  } catch {
    return false;
  }
}

module.exports = {
  PROTOCOL,
  CHALLENGE_TTL_MS,
  createChallenge,
  createProof,
  verifyProof
};
