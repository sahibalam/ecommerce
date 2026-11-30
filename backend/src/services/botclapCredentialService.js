"use strict";

const crypto = require("node:crypto");

const API_KEY_PATTERN =
  /^bc_live_[a-f0-9]{24}\.[a-f0-9]{64}$/;

const AAD = Buffer.from(
  "beauty-ecommerce:botclap:store:v1",
  "utf8"
);

function isValidApiKey(value) {
  return (
    typeof value === "string" &&
    value.length === 97 &&
    API_KEY_PATTERN.test(value)
  );
}

function getEncryptionKey(
  value = process.env.BOTCLAP_CREDENTIAL_ENCRYPTION_KEY
) {
  if (
    typeof value !== "string" ||
    value.length !== 64 ||
    !/^[a-f0-9]{64}$/i.test(value)
  ) {
    throw new Error(
      "BotClap credential encryption is not configured"
    );
  }

  return Buffer.from(value, "hex");
}

function encryptApiKey(apiKey, encryptionKey) {
  if (!isValidApiKey(apiKey)) {
    throw new Error("Invalid BotClap API key");
  }

  const key = getEncryptionKey(encryptionKey);
  const iv = crypto.randomBytes(12);

  const cipher = crypto.createCipheriv(
    "aes-256-gcm",
    key,
    iv
  );

  cipher.setAAD(AAD);

  const ciphertext = Buffer.concat([
    cipher.update(apiKey, "utf8"),
    cipher.final()
  ]);

  return {
    version: 1,
    iv: iv.toString("hex"),
    ciphertext: ciphertext.toString("hex"),
    authTag: cipher.getAuthTag().toString("hex")
  };
}

function decryptApiKey(record, encryptionKey) {
  const key = getEncryptionKey(encryptionKey);

  try {
    if (
      !record ||
      record.version !== 1 ||
      typeof record.iv !== "string" ||
      record.iv.length !== 24 ||
      !/^[a-f0-9]+$/i.test(record.iv) ||
      typeof record.authTag !== "string" ||
      record.authTag.length !== 32 ||
      !/^[a-f0-9]+$/i.test(record.authTag) ||
      typeof record.ciphertext !== "string" ||
      record.ciphertext.length !== 194 ||
      !/^[a-f0-9]+$/i.test(record.ciphertext)
    ) {
      throw new Error("Invalid credential");
    }

    const decipher = crypto.createDecipheriv(
      "aes-256-gcm",
      key,
      Buffer.from(record.iv, "hex")
    );

    decipher.setAAD(AAD);

    decipher.setAuthTag(
      Buffer.from(record.authTag, "hex")
    );

    const apiKey = Buffer.concat([
      decipher.update(
        Buffer.from(record.ciphertext, "hex")
      ),
      decipher.final()
    ]).toString("utf8");

    if (!isValidApiKey(apiKey)) {
      throw new Error("Invalid credential");
    }

    return apiKey;

  } catch {
    throw new Error("Unable to decrypt BotClap credential");
  }
}

function getKeyPrefix(apiKey) {
  if (!isValidApiKey(apiKey)) {
    throw new Error("Invalid BotClap API key");
  }

  return apiKey.slice(0, 16);
}

module.exports = {
  isValidApiKey,
  getEncryptionKey,
  encryptApiKey,
  decryptApiKey,
  getKeyPrefix
};
