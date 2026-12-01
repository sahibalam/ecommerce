"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const mongoose = require("mongoose");

const {
  createService
} = require("../../src/services/botclapSettingsService");

const credentialService = require(
  "../../src/services/botclapCredentialService"
);

const key = "bc_live_" +
  crypto.randomBytes(12).toString("hex") +
  "." +
  crypto.randomBytes(32).toString("hex");

const encryptionKey =
  crypto.randomBytes(32).toString("hex");

const adminId = new mongoose.Types.ObjectId();

function fixture(initial = null) {
  let record = initial;
  let writes = 0;
  let calls = 0;
  let connectionAllowed = true;

  const Model = {
    findById(id) {
      assert.equal(id, "store");

      return {
        select() { return this; },

        async lean() {
          return record;
        }
      };
    },

    async create(values) {
      writes++;

      record = { ...values };

      return {
        toObject() {
          return { ...record };
        }
      };
    },

    findOneAndUpdate(filter, update) {
      return {
        async lean() {
          if (
            !record ||
            record.revision !== filter.revision
          ) return null;

          writes++;

          record = {
            ...record,
            ...update.$set,
            revision: record.revision + 1
          };

          return record;
        }
      };
    }
  };

  const service = createService({
    SettingsModel: Model,

    encrypt: value =>
      credentialService.encryptApiKey(
        value, encryptionKey
      ),

    decrypt: value =>
      credentialService.decryptApiKey(
        value, encryptionKey
      ),

    connect: async value => {
      calls++;

      assert.equal(value, key);

      if (!connectionAllowed) {
        return {
          connected: false,
          code: "INVALID_API_KEY"
        };
      }

      return {
        connected: true,
        businessName: "Test Business",
        whatsappNumber: "919999999999"
      };
    }
  });

  return {
    service,
    record: () => record,
    writes: () => writes,
    calls: () => calls,
    denyConnection: () => {
      connectionAllowed = false;
    }
  };
}

const defaults = {
  revision: 0,
  enabled: true,
  storefrontChatEnabled: true
};

async function createConnected(f) {
  return f.service.updateSettings(
    adminId,
    { ...defaults, apiKey: key }
  );
}

test("missing settings return disabled defaults", async () => {
  const f = fixture();

  const result = await f.service.getSettings();

  assert.equal(result.enabled, false);
  assert.equal(result.revision, 0);
  assert.equal(f.writes(), 0);
});

test("new connection stores encrypted credential", async () => {
  const f = fixture();

  const result = await createConnected(f);

  assert.equal(result.enabled, true);
  assert.equal(result.revision, 1);
  assert.equal(result.connectionStatus, "connected");
  assert.equal(result.credential, undefined);
  assert.ok(f.record().credential);
  assert.ok(!JSON.stringify(f.record()).includes(key));
});

test("connection preview does not write settings", async () => {
  const f = fixture();

  const result = await f.service.testConnection({
    apiKey: key
  });

  assert.equal(result.connected, true);
  assert.equal(f.writes(), 0);
});

test("saved credential can test connection", async () => {
  const f = fixture();

  await createConnected(f);

  const result = await f.service.testConnection({});

  assert.equal(result.connected, true);
  assert.equal(f.writes(), 1);
  assert.equal(f.calls(), 2);
});

test("failed connection does not persist credential", async () => {
  const f = fixture();

  f.denyConnection();

  await assert.rejects(
    () => createConnected(f),
    { statusCode: 422 }
  );

  assert.equal(f.writes(), 0);
});

test("enabling without credential rejected", async () => {
  const f = fixture();

  await assert.rejects(
    () => f.service.updateSettings(adminId, defaults),
    { statusCode: 400 }
  );

  assert.equal(f.writes(), 0);
});

test("stale revision rejected before external call", async () => {
  const f = fixture();

  await createConnected(f);

  await assert.rejects(
    () => createConnected(f),
    { statusCode: 409 }
  );

  assert.equal(f.calls(), 1);
  assert.equal(f.writes(), 1);
});

test("disable works without external connection", async () => {
  const f = fixture();

  await createConnected(f);
  f.denyConnection();

  const result = await f.service.updateSettings(
    adminId,
    {
      revision: 1,
      enabled: false,
      storefrontChatEnabled: true
    }
  );

  assert.equal(result.enabled, false);
  assert.equal(f.calls(), 1);

  assert.deepEqual(
    await f.service.getPublicSettings(),
    { enabled: false, whatsappNumber: "" }
  );
});

test("credential removal clears business metadata", async () => {
  const f = fixture();

  await createConnected(f);

  const result = await f.service.updateSettings(
    adminId,
    {
      revision: 1,
      enabled: false,
      storefrontChatEnabled: false,
      removeCredential: true
    }
  );

  assert.equal(result.credentialConfigured, false);
  assert.equal(result.whatsappNumber, "");
  assert.equal(result.businessName, "");
  assert.equal(f.record().credential, null);
});

test("public endpoint exposes only chat configuration", async () => {
  const f = fixture();

  await createConnected(f);

  assert.deepEqual(
    await f.service.getPublicSettings(),
    {
      enabled: true,
      whatsappNumber: "919999999999"
    }
  );
});

test("invalid fields rejected without database writes", async () => {
  const f = fixture();

  await assert.rejects(
    () => f.service.updateSettings(adminId, {
      ...defaults,
      apiKey: key,
      orderConfirmationEnabled: true
    }),
    { statusCode: 400 }
  );

  assert.equal(f.writes(), 0);
});

test("customer sync rejected during credential replacement without writes", async () => {
  const f = fixture();

  await assert.rejects(
    () => f.service.updateSettings(adminId, {
      ...defaults,
      enabled: true,
      apiKey: key,
      customerSyncEnabled: true
    }),
    { statusCode: 400 }
  );

  assert.equal(f.writes(), 0);
});

test("customer sync rejected when integration disabled without writes", async () => {
  const f = fixture();

  await assert.rejects(
    () => f.service.updateSettings(adminId, {
      ...defaults,
      enabled: false,
      customerSyncEnabled: true
    }),
    { statusCode: 400 }
  );

  assert.equal(f.writes(), 0);
});

test("database remains disconnected", () => {
  assert.equal(mongoose.connection.readyState, 0);
});


test("notification preferences persist and clear safely", async () => {
  const f = fixture();
  await createConnected(f);

  const fields = [
    "orderConfirmation",
    "paymentConfirmation",
    "shipmentUpdates",
    "deliveryConfirmation"
  ];

  const preferences = Object.fromEntries(
    fields.map(field => [field + "Enabled", true])
  );

  const result = await f.service.updateSettings(adminId, {
    revision: 1,
    enabled: true,
    storefrontChatEnabled: true,
    ...preferences
  });

  for (const field of fields) {
    assert.equal(result.automations[field], true);
    assert.equal(f.record()[field + "Enabled"], true);
  }

  const preserved = await f.service.updateSettings(adminId, {
    revision: 2,
    enabled: true,
    storefrontChatEnabled: false
  });

  for (const field of fields) {
    assert.equal(preserved.automations[field], true);
  }

  await f.service.updateSettings(adminId, {
    revision: 3,
    enabled: true,
    storefrontChatEnabled: false,
    shipmentUpdatesEnabled: false
  });

  assert.equal(f.record().shipmentUpdatesEnabled, false);
  assert.equal(f.record().orderConfirmationEnabled, true);

  await f.service.updateSettings(adminId, {
    revision: 4,
    enabled: true,
    storefrontChatEnabled: false,
    apiKey: key
  });

  for (const field of fields) {
    assert.equal(f.record()[field + "Enabled"], false);
  }
});

test("master disable clears notification preferences", async () => {
  const f = fixture();
  await createConnected(f);

  await f.service.updateSettings(adminId, {
    revision: 1,
    enabled: true,
    storefrontChatEnabled: true,
    orderConfirmationEnabled: true
  });

  f.denyConnection();

  await f.service.updateSettings(adminId, {
    revision: 2,
    enabled: false,
    storefrontChatEnabled: false
  });

  assert.equal(f.record().orderConfirmationEnabled, false);
});
