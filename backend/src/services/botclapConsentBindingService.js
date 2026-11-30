"use strict";

const Settings = require("../models/BotClapIntegration");
const { createHash } = require("node:crypto");

const {
  decryptApiKey,
  isValidApiKey
} = require("./botclapCredentialService");

function createBindingService({
  SettingsModel = Settings,
  decrypt = decryptApiKey,
  validateKey = isValidApiKey,
  env = process.env
} = {}) {

  async function loadSettings() {
    try {
      const approvedRevision =
        env.BOTCLAP_APPROVED_INTEGRATION_REVISION;

      const approvedHash =
        env.BOTCLAP_APPROVED_KEY_SHA256;

      if (
        typeof approvedRevision !== "string" ||
        !/^(0|[1-9][0-9]*)$/.test(approvedRevision) ||
        !/^[a-f0-9]{64}$/.test(approvedHash || "")
      ) return null;

      const settings = await SettingsModel
        .findById("store")
        .select("+credential")
        .maxTimeMS(3000)
        .lean();

      if (
        !settings?.credential ||
        !Number.isSafeInteger(settings.revision) ||
        String(settings.revision) !== approvedRevision
      ) return null;

      const key = decrypt(settings.credential);

      if (!validateKey(key)) return null;

      const hash = createHash("sha256")
        .update(key)
        .digest("hex");

      if (hash !== approvedHash) return null;

      return {
        ...settings,
        integrationRevision:
          approvedRevision + ":" + hash
      };

    } catch {
      return null;
    }
  }

  return { loadSettings };
}

module.exports = {
  ...createBindingService(),
  createBindingService
};
