"use strict";

const Model = require("../models/BotClapIntegration");

const CatalogError = require("../utils/catalogError");

const {
  encryptApiKey,
  decryptApiKey,
  getKeyPrefix
} = require("./botclapCredentialService");

const {
  testBotClapConnection
} = require("./botclapConnectionService");

const {
  presentAdminSettings,
  presentPublicSettings
} = require("./botclapSettingsPresenter");

const {
  updateIntegrationSchema,
  testConnectionSchema
} = require("../validators/botclapIntegrationValidation");

function fail(status, code, message) {
  throw new CatalogError(status, code, message);
}

function createService({
  SettingsModel = Model,
  connect = testBotClapConnection,
  encrypt = encryptApiKey,
  decrypt = decryptApiKey
} = {}) {

  async function read(includeCredential = false) {
    const query = SettingsModel.findById("store");

    if (includeCredential) {
      query.select("+credential");
    }

    return query.lean();
  }

  async function getSettings() {
    return presentAdminSettings(await read());
  }

  async function getPublicSettings() {
    return presentPublicSettings(await read());
  }

  function encryptCredential(apiKey) {
    try {
      return encrypt(apiKey);
    } catch {
      fail(
        503,
        "ENCRYPTION_UNAVAILABLE",
        "Credential encryption is not configured"
      );
    }
  }

  function decryptCredential(record) {
    try {
      return decrypt(record.credential);
    } catch {
      fail(
        503,
        "CREDENTIAL_UNAVAILABLE",
        "Unable to access saved credential"
      );
    }
  }

  async function testConnection(input) {
    const parsed = testConnectionSchema.safeParse(input);

    if (!parsed.success) {
      fail(400, "INVALID_CONNECTION_REQUEST",
        "Invalid connection request");
    }

    let apiKey = parsed.data.apiKey;

    if (!apiKey) {
      const record = await read(true);

      if (!record?.credential) {
        fail(400, "CREDENTIAL_REQUIRED",
          "Enter your BotClap API key");
      }

      apiKey = decryptCredential(record);
    }

    // Preview only: no database changes.
    return connect(apiKey);
  }

  async function updateSettings(adminId, input) {
    const parsed = updateIntegrationSchema.safeParse(input);

    if (!parsed.success) {
      fail(400, "INVALID_INTEGRATION_SETTINGS",
        "Invalid integration settings");
    }

    const {
      revision,
      enabled,
      storefrontChatEnabled,
      customerSyncEnabled,
      apiKey,
      removeCredential
    } = parsed.data;

    const current = await read(true);

    if ((current?.revision ?? 0) !== revision) {
      fail(409, "INTEGRATION_VERSION_CONFLICT",
        "Settings changed. Reload and try again.");
    }

    const values = {
      enabled,
      storefrontChatEnabled,
      customerSyncEnabled: Boolean(
        enabled &&
        !removeCredential &&
        !apiKey &&
        (
          customerSyncEnabled ??
          current?.customerSyncEnabled
        )
      ),
      updatedBy: adminId
    };

    for (const field of [
      "orderConfirmationEnabled",
      "paymentConfirmationEnabled",
      "shipmentUpdatesEnabled",
      "deliveryConfirmationEnabled",
    ]) {
      values[field] = Boolean(
        enabled &&
        !removeCredential &&
        !apiKey &&
        (parsed.data[field] ?? current?.[field])
      );
    }

    if (removeCredential) {
      Object.assign(values, {
        credential: null,
        contactsWriteAllowed: false,
        keyPrefix: "",
        businessName: "",
        whatsappNumber: "",
        connectionStatus: "not_connected",
        lastTestedAt: null,
        enabled: false,
        storefrontChatEnabled: false,
        customerSyncEnabled: false
      });

    } else if (apiKey || enabled) {
      let candidate = apiKey;

      if (!candidate) {
        if (!current?.credential) {
          fail(400, "CREDENTIAL_REQUIRED",
            "Enter your BotClap API key");
        }

        candidate = decryptCredential(current);
      }

      // Encrypt before making the external request.
      const encrypted = apiKey
        ? encryptCredential(candidate)
        : null;

      const result = await connect(candidate);

      if (!result.connected) {
        fail(422, "BOTCLAP_CONNECTION_FAILED",
          "BotClap connection could not be verified");
      }

      if (
        values.customerSyncEnabled === true &&
        result.contactsWriteAllowed !== true
      ) {
        fail(
          403,
          "BOTCLAP_CONTACT_PERMISSION_REQUIRED",
          "BotClap API key requires contacts:write permission"
        );
      }

      Object.assign(values, {
        businessName: result.businessName,
        contactsWriteAllowed:
          result.contactsWriteAllowed === true,
        whatsappNumber: result.whatsappNumber,
        connectionStatus: "connected",
        lastTestedAt: new Date()
      });

      if (apiKey) {
        values.credential = encrypted;
        values.keyPrefix = getKeyPrefix(candidate);
      }
    }

    // Disabling integration does not require BotClap
    // to be online.

    let updated;

    if (!current) {
      try {
        const document = await SettingsModel.create({
          _id: "store",
          ...values,
          revision: 1
        });

        updated = document.toObject();

      } catch (error) {
        if (error.code === 11000) {
          fail(409, "INTEGRATION_VERSION_CONFLICT",
            "Settings changed. Reload and try again.");
        }

        throw error;
      }

    } else {
      updated = await SettingsModel.findOneAndUpdate(
        {
          _id: "store",
          revision
        },
        {
          $set: values,
          $inc: { revision: 1 }
        },
        {
          returnDocument: "after",
          runValidators: true
        }
      ).lean();
    }

    if (!updated) {
      fail(409, "INTEGRATION_VERSION_CONFLICT",
        "Settings changed. Reload and try again.");
    }

    return presentAdminSettings(updated);
  }

  return {
    getSettings,
    getPublicSettings,
    testConnection,
    updateSettings
  };
}

module.exports = {
  ...createService(),
  createService
};
