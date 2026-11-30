"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { createHash } = require("node:crypto");

const {
  createBindingService
} = require(
  "../../src/services/botclapConsentBindingService"
);

const key = "mock-approved-key";

const hash = createHash("sha256")
  .update(key)
  .digest("hex");

function makeService({
  revision = 4,
  approvedRevision = "4",
  approvedHash = hash,
  credential = {}
} = {}) {
  return createBindingService({
    env: {
      BOTCLAP_APPROVED_INTEGRATION_REVISION:
        approvedRevision,
      BOTCLAP_APPROVED_KEY_SHA256:
        approvedHash
    },
    decrypt: () => key,
    validateKey: () => true,
    SettingsModel: {
      findById(id) {
        assert.equal(id, "store");

        return {
          select() { return this; },
          maxTimeMS() { return this; },
          async lean() {
            return { revision, credential };
          }
        };
      }
    }
  });
}

test("approved revision and credential produce binding", async () => {
  const result = await makeService().loadSettings();

  assert.equal(
    result.integrationRevision,
    "4:" + hash
  );
});

test("different integration revision is rejected", async () => {
  assert.equal(
    await makeService({
      revision: 5
    }).loadSettings(),
    null
  );
});

test("different credential fingerprint is rejected", async () => {
  assert.equal(
    await makeService({
      approvedHash: "a".repeat(64)
    }).loadSettings(),
    null
  );
});

test("missing credential is rejected", async () => {
  assert.equal(
    await makeService({
      credential: null
    }).loadSettings(),
    null
  );
});

test("invalid approved revision is rejected", async () => {
  assert.equal(
    await makeService({
      approvedRevision: ""
    }).loadSettings(),
    null
  );
});
