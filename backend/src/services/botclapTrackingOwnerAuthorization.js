"use strict";

const crypto = require("node:crypto");

const {
  decryptApiKey,
  isValidApiKey
} = require("./botclapCredentialService");

function getOwnerAuthorization(
  settings,
  { decrypt = decryptApiKey, now = Date.now() } = {}
) {
  try {
    const auth = settings?.orderTrackingAuthorization;

    if (
      settings?.enabled !== true ||
      settings.connectionStatus !== "connected" ||
      !settings.credential ||
      auth?.enabled !== true ||
      auth.revokedAt != null ||
      !/^[a-f0-9]{24}$/.test(auth.integrationId || "") ||
      !/^[a-f0-9]{24}$/.test(auth.clientId || "") ||
      !/^[0-9]{5,30}$/.test(auth.wabaId || "") ||
      !Number.isSafeInteger(auth.revision) ||
      auth.revision < 1 ||
      !Number.isSafeInteger(settings.revision) ||
      !/^[a-f0-9]{24}$/i.test(
        String(auth.authorizedBy || "")
      ) ||
      !/^[a-f0-9]{64}$/.test(
        auth.credentialFingerprint || ""
      )
    ) return null;

    const authorizedAt =
      new Date(auth.authorizedAt).getTime();

    if (
      !Number.isFinite(now) ||
      !Number.isFinite(authorizedAt) ||
      authorizedAt <= 0 ||
      authorizedAt > now
    ) return null;

    const key = decrypt(settings.credential);

    if (!isValidApiKey(key)) return null;

    const fingerprint = crypto
      .createHash("sha256")
      .update(key)
      .digest("hex");

    if (!crypto.timingSafeEqual(
      Buffer.from(fingerprint, "hex"),
      Buffer.from(auth.credentialFingerprint, "hex")
    )) return null;

    return Object.freeze({
      integrationId: auth.integrationId,
      clientId: auth.clientId,
      wabaId: auth.wabaId,
      revision: auth.revision,
      settingsRevision: settings.revision,
      authorizedAt,
      authorizedBy: String(auth.authorizedBy),
      fingerprint
    });

  } catch {
    return null;
  }
}

function sameOwnerAuthorization(first, current) {
  if (!first || !current) return false;

  return [
    "integrationId", "clientId", "wabaId",
    "revision",
    "settingsRevision",
    "authorizedAt",
    "authorizedBy",
    "fingerprint"
  ].every(key =>
    Object.hasOwn(first, key) &&
    Object.hasOwn(current, key) &&
    first[key] === current[key]
  );
}

module.exports = {
  getOwnerAuthorization,
  sameOwnerAuthorization
};
