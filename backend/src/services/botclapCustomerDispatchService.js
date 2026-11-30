"use strict";

const Settings = require("../models/BotClapIntegration");

const {
  decryptApiKey,
  isValidApiKey
} = require("./botclapCredentialService");

const {
  customerSyncSchema
} = require("../validators/botclapCustomerValidation");

const {
  customerSyncV2Schema
} = require("../validators/botclapCustomerV2Validation");

const CONTACT_V2_URL =
  "https://botclap.com/api/integrations/v2/contacts/upsert";

const CONTACT_URL =
  "https://botclap.com/api/integrations/v1/contacts/upsert";

function failure(code, retryable = false) {
  return {
    accepted: false,
    retryable,
    code
  };
}

async function readSettings() {
  return Settings.findById("store")
    .select("+credential")
    .lean();
}

async function readLimitedJson(response) {
  if (!response.body) {
    throw new Error("EMPTY_RESPONSE");
  }

  const reader = response.body.getReader();
  const chunks = [];
  let size = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();

      if (done) break;

      size += value.byteLength;

      if (size > 16384) {
        throw new Error("RESPONSE_TOO_LARGE");
      }

      chunks.push(Buffer.from(value));
    }

    return JSON.parse(
      Buffer.concat(chunks).toString("utf8")
    );
  } finally {
    await reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}

function createCustomerDispatcher({
  loadSettings = readSettings,
  decrypt = decryptApiKey,
  fetchImpl = globalThis.fetch,
  isEnabled = () =>
    process.env.BOTCLAP_CUSTOMER_DISPATCH_ENABLED === "true"
} = {}) {

  async function dispatch(input, integrationRevision) {
    const isV2 = input?.version === 2;
    // This store uses basic contacts only; never fall back to V1 purchase sharing.
    if (!isV2 || Object.hasOwn(input, "purchaseAttributes") ||
        input.processingAuthorization?.purchaseHistoryAuthorized !== false) {
      return { ...failure("BASIC_CONTACT_ONLY"), paused: true };
    }

    // V2 remains blocked until the receiver and
    // authorization safeguards are fully integrated.
    if (
      process.env.BOTCLAP_CUSTOMER_V2_ENABLED !== "true" ||
      process.env.BOTCLAP_PROCESSING_APPROVED !== "true" ||
      process.env.BOTCLAP_BASIC_CONTACT_ACTIVATION_ENABLED !== "true"
    ) {
      return {
        ...failure("CUSTOMER_V2_ACTIVATION_PENDING"),
        paused: true
      };
    }
    if (!isEnabled()) {
      return {
        ...failure("CUSTOMER_DISPATCH_DISABLED"),
        paused: true
      };
    }

    const schema = isV2
      ? customerSyncV2Schema
      : customerSyncSchema;

    const parsed = schema.safeParse(input);

    if (!parsed.success) {
      return failure("INVALID_CUSTOMER_PAYLOAD");
    }

    if (
      !Number.isSafeInteger(integrationRevision) ||
      integrationRevision < 0
    ) {
      return failure("INVALID_INTEGRATION_REVISION");
    }

    let settings;

    try {
      settings = await loadSettings();
    } catch {
      return failure("SETTINGS_UNAVAILABLE", true);
    }

    if (
      settings?.enabled !== true ||
      settings?.customerSyncEnabled !== true ||
      settings?.contactsWriteAllowed !== true ||
      settings?.connectionStatus !== "connected" ||
      settings?.revision !== integrationRevision ||
      !settings?.credential
    ) {
      return {
        ...failure("INTEGRATION_CHANGED_OR_DISABLED"),
        cancelled: true
      };
    }

    let apiKey;

    try {
      apiKey = decrypt(settings.credential);

      if (!isValidApiKey(apiKey)) {
        return failure("CREDENTIAL_UNAVAILABLE");
      }
    } catch {
      return failure("CREDENTIAL_UNAVAILABLE");
    }

    // Check again immediately before external request.
    if (!isEnabled()) {
      return {
        ...failure("CUSTOMER_DISPATCH_DISABLED"),
        paused: true
      };
    }

    try {
      const response = await fetchImpl(
        isV2 ? CONTACT_V2_URL : CONTACT_URL, {
        method: "POST",
        redirect: "error",
        cache: "no-store",
        signal: AbortSignal.timeout(8000),
        headers: {
          Authorization: "Bearer " + apiKey,
          "Content-Type": "application/json",
          Accept: "application/json"
        },
        body: JSON.stringify(parsed.data)
      });

      if (!response.ok) {
        if (response.body) {
          await response.body.cancel().catch(() => {});
        }

        const status = response.status;

        return failure(
          "UPSTREAM_" + status,
          [408, 425, 429].includes(status) ||
          status >= 500
        );
      }

      const result = await readLimitedJson(response);

      if (
        result.success !== true ||
        result.synchronized !== true
      ) {
        return failure(
          "INVALID_ACKNOWLEDGEMENT",
          true
        );
      }

      return { accepted: true };

    } catch {
      return failure(
        "NETWORK_OR_RESPONSE_ERROR",
        true
      );
    }
  }

  return { dispatch };
}

module.exports = {
  ...createCustomerDispatcher(),
  createCustomerDispatcher,
  CONTACT_URL,
  CONTACT_V2_URL
};
