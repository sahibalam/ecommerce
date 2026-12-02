"use strict";

const crypto = require("node:crypto");

const Model = require("../models/BotClapIntegration");

const {
  updateTrackingAuthorizationSchema
} = require("../validators/botclapIntegrationValidation");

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

  async function updateTrackingAuthorization(adminId, input) {
    const parsed =
      updateTrackingAuthorizationSchema.safeParse(input);

    if (!parsed.success) {
      fail(400, "INVALID_TRACKING_SETTINGS",
        "Invalid tracking permission request");
    }

    if (!/^[a-f0-9]{24}$/i.test(String(adminId || ""))) {
      fail(403, "INTEGRATION_ACCESS_DENIED",
        "Owner access required");
    }

    const current = await read(true);

    if (!current) {
      fail(400, "CREDENTIAL_REQUIRED",
        "Connect BotClap before configuring tracking");
    }

    const previous =
      current.orderTrackingAuthorization || {};

    const revision = previous.revision ?? 0;

    if (
      !Number.isSafeInteger(revision) ||
      revision < 0 ||
      revision >= Number.MAX_SAFE_INTEGER ||
      current.revision !== parsed.data.settingsRevision ||
      revision !== parsed.data.revision
    ) {
      fail(409, "INTEGRATION_VERSION_CONFLICT",
        "Settings changed. Reload and try again.");
    }

    const enabled = parsed.data.enabled;
    const now = new Date();

    let fingerprint = "";
    let identity = { integrationId: "", clientId: "", wabaId: "" };

    if (enabled) {
      if (
        current.enabled !== true ||
        current.connectionStatus !== "connected" ||
        !current.credential ||
        !current.keyPrefix
      ) {
        fail(400, "TRACKING_CONNECTION_REQUIRED",
          "Connect and verify BotClap before enabling tracking");
      }

      const apiKey = decryptCredential(current);

      const result = await connect(apiKey);

      if (!result.connected) {
        fail(422, "BOTCLAP_CONNECTION_FAILED",
          "BotClap connection could not be verified");
      }

      if (result.trackingAllowed !== true ||
          !/^[a-f0-9]{24}$/.test(result.identity?.integrationId || "") ||
          !/^[a-f0-9]{24}$/.test(result.identity?.clientId || "") ||
          !/^[0-9]{5,30}$/.test(result.identity?.wabaId || "")) {
        fail(422, "TRACKING_IDENTITY_REQUIRED",
          "BotClap tracking identity or messaging permission unavailable");
      }
      identity = { integrationId: result.identity.integrationId,
        clientId: result.identity.clientId, wabaId: result.identity.wabaId };

      fingerprint = crypto
        .createHash("sha256")
        .update(apiKey)
        .digest("hex");
    }

    const filter = {
      _id: "store",
      revision: current.revision
    };

    if (revision === 0) {
      filter.$or = [
        { "orderTrackingAuthorization.revision": 0 },
        {
          "orderTrackingAuthorization.revision": {
            $exists: false
          }
        }
      ];
    } else {
      filter["orderTrackingAuthorization.revision"] =
        revision;
    }

    const authorization = {
      enabled,
      revision: revision + 1,
      authorizedAt: enabled
        ? now
        : previous.authorizedAt || null,
      authorizedBy: enabled
        ? adminId
        : previous.authorizedBy || null,
      revokedAt: enabled ? null : now,
      ...identity,
      credentialFingerprint: fingerprint
    };

    const updated = await SettingsModel.findOneAndUpdate(
      filter,
      {
        $set: {
          orderTrackingAuthorization: authorization
        }
      },
      {
        returnDocument: "after",
        runValidators: true
      }
    ).lean();

    if (!updated) {
      fail(409, "INTEGRATION_VERSION_CONFLICT",
        "Settings changed. Reload and try again.");
    }

    return presentAdminSettings(updated);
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

    const revokeTracking = Boolean(
      !enabled || apiKey || removeCredential
    );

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
          $set: {
            ...values,
            ...(revokeTracking ? {
              "orderTrackingAuthorization.enabled": false,
              "orderTrackingAuthorization.revokedAt": new Date(),
              "orderTrackingAuthorization.credentialFingerprint": "",
              "orderTrackingAuthorization.integrationId": "",
              "orderTrackingAuthorization.clientId": "",
              "orderTrackingAuthorization.wabaId": ""
            } : {})
          },
          $inc: {
            revision: 1,
            ...(revokeTracking ? {
              "orderTrackingAuthorization.revision": 1
            } : {})
          }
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
    updateSettings,
    updateTrackingAuthorization
  };
}

module.exports = {
  ...createService(),
  createService
};
