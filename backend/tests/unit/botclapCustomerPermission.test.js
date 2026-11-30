"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const mongoose = require("mongoose");

const {
  testBotClapConnection
} = require("../../src/services/botclapConnectionService");

const {
  presentAdminSettings,
  presentPublicSettings
} = require("../../src/services/botclapSettingsPresenter");

const {
  createCustomerDispatcher
} = require("../../src/services/botclapCustomerDispatchService");

const key =
  "bc_live_" + "a".repeat(24) + "." + "b".repeat(64);

function mockFetch(permissions) {
  return async () => new Response(
    JSON.stringify({
      success: true,
      connected: true,
      apiVersion: "v1",

      application: {
        type: "ecommerce"
      },

      business: {
        name: "Offline Test Store",
        whatsappNumber: "919876543210"
      },

      permissions
    }),
    {
      status: 200,
      headers: {
        "Content-Type": "application/json"
      }
    }
  );
}

test("read-only API key does not grant contact permission", async () => {
  const result = await testBotClapConnection(key, {
    fetchImpl: mockFetch(["connection:read"])
  });

  assert.equal(result.connected, true);
  assert.notEqual(result.contactsWriteAllowed, true);
});

test("contact permission returned only when explicitly granted", async () => {
  const result = await testBotClapConnection(key, {
    fetchImpl: mockFetch([
      "connection:read",
      "contacts:write"
    ])
  });

  assert.equal(result.connected, true);
  assert.equal(result.contactsWriteAllowed, true);
});

test("contact permission alone does not bypass connection permission", async () => {
  const result = await testBotClapConnection(key, {
    fetchImpl: mockFetch(["contacts:write"])
  });

  assert.equal(result.connected, false);
});

test("legacy settings do not assume contact permission", () => {
  const result = presentAdminSettings({
    enabled: true,
    customerSyncEnabled: true
  });

  assert.equal(result.contactsWriteAllowed, false);
});

test("verified permission exposed only to admin", () => {
  const record = {
    enabled: true,
    storefrontChatEnabled: true,
    contactsWriteAllowed: true,
    keyPrefix: "offline",
    connectionStatus: "connected",
    whatsappNumber: "919876543210"
  };

  assert.equal(
    presentAdminSettings(record).contactsWriteAllowed,
    true
  );

  assert.deepEqual(
    presentPublicSettings(record),
    {
      enabled: true,
      whatsappNumber: "919876543210"
    }
  );
});

const payload = {
  version: 1,
  customerType: "registered",
  referenceId: "a".repeat(24),
  name: "Offline Customer",
  phoneNumber: "919876543210",
  email: "offline@example.com",
  city: "Kolkata",
  state: "West Bengal",
  crmConsent: true,
  marketingConsent: false,
  consentRecordedAt: new Date().toISOString(),
  source: "ecommerce"
};

const settings = {
  enabled: true,
  customerSyncEnabled: true,
  connectionStatus: "connected",
  revision: 1,
  credential: {}
};

test("unverified permission blocks dispatch before decrypt and network", async () => {
  for (const permission of [undefined, false]) {
    let requests = 0;
    let decryptions = 0;

    const dispatcher = createCustomerDispatcher({
      isEnabled: () => true,

      loadSettings: async () => ({
        ...settings,
        contactsWriteAllowed: permission
      }),

      decrypt: () => {
        decryptions++;
        return key;
      },

      fetchImpl: async () => {
        requests++;
        throw new Error("Unexpected network request");
      }
    });

    const result = await dispatcher.dispatch(
      payload,
      1
    );

    assert.equal(result.accepted, false);
    assert.equal(result.cancelled, true);
    assert.equal(decryptions, 0);
    assert.equal(requests, 0);
  }
});

test("verified permission allows mocked contact dispatch", async () => {
  let requests = 0;

  const dispatcher = createCustomerDispatcher({
    isEnabled: () => true,

    loadSettings: async () => ({
      ...settings,
      contactsWriteAllowed: true
    }),

    decrypt: () => key,

    fetchImpl: async (url, options) => {
      requests++;

      assert.equal(
        url,
        "https://botclap.com/api/integrations/v1/contacts/upsert"
      );

      assert.equal(options.method, "POST");

      assert.equal(
        options.headers.Authorization,
        "Bearer " + key
      );

      return new Response(
        JSON.stringify({
          success: true,
          synchronized: true
        }),
        {
          status: 200,
          headers: {
            "Content-Type": "application/json"
          }
        }
      );
    }
  });

  const result = await dispatcher.dispatch(
    payload,
    1
  );

  assert.equal(result.accepted, true);
  assert.equal(requests, 1);
});

test("database remains disconnected", () => {
  assert.equal(mongoose.connection.readyState, 0);
});
