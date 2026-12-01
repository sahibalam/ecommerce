"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const mongoose = require("mongoose");

const Model = require(
  "../../src/models/BotClapIntegration"
);

const credentials = require(
  "../../src/services/botclapCredentialService"
);

const connection = require(
  "../../src/services/botclapConnectionService"
);

const presenter = require(
  "../../src/services/botclapSettingsPresenter"
);

const validation = require(
  "../../src/validators/botclapIntegrationValidation"
);

const key =
  "bc_live_" +
  crypto.randomBytes(12).toString("hex") +
  "." +
  crypto.randomBytes(32).toString("hex");

const encryptionKey =
  crypto.randomBytes(32).toString("hex");

function encrypted() {
  return credentials.encryptApiKey(
    key,
    encryptionKey
  );
}

test("valid API key format", () => {
  assert.equal(credentials.isValidApiKey(key), true);
});

test("invalid API key rejected", () => {
  assert.equal(credentials.isValidApiKey("invalid"), false);
  assert.equal(credentials.isValidApiKey(key + "\n"), false);
});

test("AES-GCM round trip", () => {
  assert.equal(
    credentials.decryptApiKey(encrypted(), encryptionKey),
    key
  );
});

test("plaintext absent from encrypted credential", () => {
  assert.ok(!JSON.stringify(encrypted()).includes(key));
});

test("random IV produces different ciphertext", () => {
  const a = encrypted();
  const b = encrypted();

  assert.notEqual(a.iv, b.iv);
  assert.notEqual(a.ciphertext, b.ciphertext);
});

test("wrong encryption key rejected", () => {
  assert.throws(() =>
    credentials.decryptApiKey(
      encrypted(),
      crypto.randomBytes(32).toString("hex")
    )
  );
});

test("tampered ciphertext rejected", () => {
  const record = encrypted();

  record.ciphertext =
    (record.ciphertext[0] === "0" ? "1" : "0") +
    record.ciphertext.slice(1);

  assert.throws(() =>
    credentials.decryptApiKey(record, encryptionKey)
  );
});

test("tampered authentication tag rejected", () => {
  const record = encrypted();

  record.authTag =
    (record.authTag[0] === "0" ? "1" : "0") +
    record.authTag.slice(1);

  assert.throws(() =>
    credentials.decryptApiKey(record, encryptionKey)
  );
});

test("invalid encryption configuration rejected", () => {
  assert.throws(() => credentials.encryptApiKey(key, ""));
});

test("model disabled by default", () => {
  const record = new Model();

  assert.equal(record.enabled, false);
  assert.equal(record.storefrontChatEnabled, false);
  assert.equal(record.connectionStatus, "not_connected");
  assert.equal(record.revision, 0);
  assert.equal(record.customerSyncEnabled, false);
});

test("model serialization hides credential", () => {
  const record = new Model({
    credential: encrypted()
  });

  assert.equal(record.toJSON().credential, undefined);
  assert.equal(record.toObject().credential, undefined);
});

test("credential excluded from ordinary database queries", () => {
  assert.equal(
    Model.schema.path("credential").options.select,
    false
  );
});

test("admin response never exposes credential", () => {
  const result = presenter.presentAdminSettings({
    credential: encrypted(),
    apiKey: key,
    keyPrefix: credentials.getKeyPrefix(key)
  });

  assert.equal(result.credentialConfigured, true);
  assert.equal(result.credential, undefined);
  assert.equal(result.apiKey, undefined);
  assert.ok(!JSON.stringify(result).includes(key));
});

test("public configuration defaults to disabled", () => {
  assert.deepEqual(
    presenter.presentPublicSettings(null),
    { enabled: false, whatsappNumber: "" }
  );
});

test("master disable overrides storefront chat", () => {
  assert.deepEqual(
    presenter.presentPublicSettings({
      enabled: false,
      storefrontChatEnabled: true,
      connectionStatus: "connected",
      keyPrefix: "bc_live_example",
      whatsappNumber: "919999999999"
    }),
    { enabled: false, whatsappNumber: "" }
  );
});

test("public configuration contains only safe fields", () => {
  const result = presenter.presentPublicSettings({
    enabled: true,
    storefrontChatEnabled: true,
    connectionStatus: "connected",
    keyPrefix: "bc_live_example",
    whatsappNumber: "919999999999",
    credential: encrypted()
  });

  assert.deepEqual(result, {
    enabled: true,
    whatsappNumber: "919999999999"
  });
});

test("failed connection disables public chat", () => {
  assert.equal(
    presenter.presentPublicSettings({
      enabled: true,
      storefrontChatEnabled: true,
      connectionStatus: "failed",
      keyPrefix: "bc_live_example",
      whatsappNumber: "919999999999"
    }).enabled,
    false
  );
});

test("valid settings accepted", () => {
  assert.equal(
    validation.updateIntegrationSchema.safeParse({
      revision: 0,
      enabled: false,
      storefrontChatEnabled: false,
      apiKey: key
    }).success,
    true
  );
});

test("arbitrary API URL rejected", () => {
  assert.equal(
    validation.updateIntegrationSchema.safeParse({
      revision: 0,
      enabled: false,
      storefrontChatEnabled: false,
      apiBaseUrl: "http://localhost"
    }).success,
    false
  );
});

test("customer sync requires enabled integration", () => {
  assert.equal(
    validation.updateIntegrationSchema.safeParse({
      revision: 0,
      enabled: false,
      storefrontChatEnabled: false,
      customerSyncEnabled: true
    }).success,
    false
  );
});

test("customer sync preference accepted when integration enabled", () => {
  assert.equal(
    validation.updateIntegrationSchema.safeParse({
      revision: 1,
      enabled: true,
      storefrontChatEnabled: false,
      customerSyncEnabled: true
    }).success,
    true
  );
});

test("customer sync rejected during credential replacement", () => {
  assert.equal(
    validation.updateIntegrationSchema.safeParse({
      revision: 1,
      enabled: true,
      storefrontChatEnabled: false,
      apiKey: key,
      customerSyncEnabled: true
    }).success,
    false
  );
});

test("customer sync requires strict boolean", () => {
  assert.equal(
    validation.updateIntegrationSchema.safeParse({
      revision: 1,
      enabled: true,
      storefrontChatEnabled: false,
      customerSyncEnabled: "true"
    }).success,
    false
  );
});

test("future automations remain locked", () => {
  for (const field of [
    "abandonedCartEnabled",
    "reviewRequestEnabled",
    "repeatPurchaseEnabled"
  ]) {
    assert.equal(
      validation.updateIntegrationSchema.safeParse({
        revision: 1,
        enabled: true,
        storefrontChatEnabled: false,
        [field]: true
      }).success,
      false,
      field + " must remain locked"
    );
  }
});

test("credential removal while enabled rejected", () => {
  assert.equal(
    validation.updateIntegrationSchema.safeParse({
      revision: 0,
      enabled: true,
      storefrontChatEnabled: true,
      removeCredential: true
    }).success,
    false
  );
});

test("invalid revision rejected", () => {
  assert.equal(
    validation.updateIntegrationSchema.safeParse({
      revision: -1,
      enabled: false,
      storefrontChatEnabled: false
    }).success,
    false
  );
});

test("connection uses fixed HTTPS URL and bearer key", async () => {
  const result = await connection.testBotClapConnection(
    key,
    {
      fetchImpl: async (url, options) => {
        assert.equal(
          url,
          "https://botclap.com/api/integrations/v1/connection"
        );

        assert.equal(options.redirect, "error");

        assert.equal(
          options.headers.Authorization,
          "Bearer " + key
        );

        return Response.json({
          success: true,
          connected: true,
          apiVersion: "v1",
          application: {
            type: "ecommerce"
          },
          business: {
            name: "Test Business",
            whatsappNumber: "+91 99999 99999"
          },
          permissions: ["connection:read"]
        });
      }
    }
  );

  assert.deepEqual(result, {
    connected: true,
    businessName: "Test Business",
    whatsappNumber: "919999999999"
  });
});

test("unauthorized connection rejected", async () => {
  const result = await connection.testBotClapConnection(
    key,
    {
      fetchImpl: async () =>
        new Response(null, { status: 401 })
    }
  );

  assert.equal(result.connected, false);
  assert.equal(result.code, "INVALID_API_KEY");
});

test("expired subscription denied", async () => {
  const result = await connection.testBotClapConnection(
    key,
    {
      fetchImpl: async () =>
        new Response(null, { status: 403 })
    }
  );

  assert.equal(result.connected, false);
  assert.equal(result.code, "ACCESS_DENIED");
});

test("network error returns safe failure", async () => {
  const result = await connection.testBotClapConnection(
    key,
    {
      fetchImpl: async () => {
        throw new Error("Network error");
      }
    }
  );

  assert.equal(result.connected, false);
  assert.equal(result.code, "BOTCLAP_UNAVAILABLE");
});

test("wrong application type rejected", async () => {
  const result = await connection.testBotClapConnection(
    key,
    {
      fetchImpl: async () => Response.json({
        success: true,
        connected: true,
        apiVersion: "v1",
        application: { type: "billing" },
        business: {
          name: "Test",
          whatsappNumber: "919999999999"
        },
        permissions: ["connection:read"]
      })
    }
  );

  assert.equal(result.connected, false);
});

test("oversized upstream response rejected", async () => {
  const result = await connection.testBotClapConnection(
    key,
    {
      fetchImpl: async () => Response.json({
        data: "x".repeat(40000)
      })
    }
  );

  assert.equal(result.connected, false);
  assert.equal(result.code, "INVALID_RESPONSE");
});

test("database remains disconnected", () => {
  assert.equal(mongoose.connection.readyState, 0);
});


test("order notification preferences require safe configuration", () => {
  const fields = [
    "orderConfirmationEnabled",
    "paymentConfirmationEnabled",
    "shipmentUpdatesEnabled",
    "deliveryConfirmationEnabled"
  ];

  for (const field of fields) {
    const input = {
      revision: 1,
      enabled: true,
      storefrontChatEnabled: true,
      [field]: true
    };

    assert.equal(
      validation.updateIntegrationSchema.safeParse(input).success,
      true
    );

    for (const change of [
      { enabled: false },
      { apiKey: key },
      { removeCredential: true },
      { [field]: "true" }
    ]) {
      assert.equal(
        validation.updateIntegrationSchema.safeParse({
          ...input, ...change
        }).success,
        false
      );
    }
  }
});

test("notification presenter reflects saved preferences", () => {
  const record = {
    enabled: true,
    connectionStatus: "connected",
    keyPrefix: "bc_live_example",
    orderConfirmationEnabled: true,
    paymentConfirmationEnabled: true,
    shipmentUpdatesEnabled: true,
    deliveryConfirmationEnabled: true
  };

  const keys = [
    "orderConfirmation",
    "paymentConfirmation",
    "shipmentUpdates",
    "deliveryConfirmation"
  ];

  for (const key of keys) {
    assert.equal(
      presenter.presentAdminSettings(record).automations[key],
      true
    );

    assert.equal(
      presenter.presentAdminSettings({
        ...record, enabled: false
      }).automations[key],
      false
    );
  }
});
