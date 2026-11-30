"use strict";

const crypto = require("node:crypto");

const {
  decryptApiKey,
  isValidApiKey
} = require("./botclapCredentialService");

async function bindNotificationSettings(
  settings,
  env=process.env,
  decrypt=decryptApiKey
) {
  try {
    const revision =
      env.BOTCLAP_NOTIFICATION_APPROVED_REVISION;

    const hash =
      env.BOTCLAP_NOTIFICATION_APPROVED_KEY_SHA256;

    if (
      !settings?.credential ||
      !Number.isSafeInteger(settings.revision) ||
      !/^(0|[1-9]\d*)$/.test(revision || "") ||
      String(settings.revision)!==revision ||
      !/^[a-f0-9]{64}$/.test(hash || "")
    ) return null;

    const key=await decrypt(settings.credential);

    if (!isValidApiKey(key)) return null;

    const actual=crypto
      .createHash("sha256")
      .update(key)
      .digest();

    if (!crypto.timingSafeEqual(
      actual,
      Buffer.from(hash,"hex")
    )) return null;

    return settings;
  } catch {
    return null;
  }
}

module.exports={bindNotificationSettings};
