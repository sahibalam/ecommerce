"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");

const { createHandler } = require(
  "../../src/routes/botclapMarketing.routes"
);

const id = "a".repeat(24);
const clientId = "b".repeat(24);
const referenceId = "c".repeat(24);
const secret = "d".repeat(64);
const phone = "919876543210";

async function run(options = {}) {
  const env = {
    BOTCLAP_MARKETING_LOOKUP_ENABLED: "true",
    BOTCLAP_MARKETING_SHARED_SECRET: secret,
    BOTCLAP_APPROVED_INTEGRATION_ID: id,
    BOTCLAP_APPROVED_CLIENT_ID: clientId,
    BOTCLAP_APPROVED_WABA_ID: "123456789",
    ...options.env
  };

  const customer = {
    role: "customer",
    isActive: true,
    phoneNumber: "+" + phone,
    verifiedPhoneNumber: "+" + phone,
    phoneVerifiedAt: new Date(),
    communicationConsent: {
      crmConsent: false,
      marketingConsent: true,
      marketingConsentUpdatedAt: new Date(),
      marketingConsentPolicyVersion: "v1"
    },
    ...options.customer
  };

  const query = value => ({
    select() { return this; },
    maxTimeMS() { return this; },
    async lean() { return value; }
  });

  const handler = createHandler({
    env,
    SettingsModel: {
      findById: () => query({ revision: 1 })
    },
    CustomerModel: {
      findOne: () => query(customer)
    },
    loadAuthorization: async () => ({
      enabled: options.approved !== false
    })
  });

  let result;

  await handler({
    get: () => options.token ?? "Bearer " + secret,
    is: () => true,
    body: {
      integrationId: id,
      clientId,
      referenceId,
      wabaId: "123456789",
      phoneNumber: phone,
      ...options.input
    }
  }, {
    set() {},
    status(code) {
      this.code = code;
      return this;
    },
    json(body) {
      result = { status: this.code, ...body };
      return this;
    }
  });

  return result;
}

test("explicit independent marketing consent allows", async () => {
  assert.equal((await run()).authorized, true);
});

test("disabled lookup denies", async () => {
  assert.equal((await run({
    env: { BOTCLAP_MARKETING_LOOKUP_ENABLED: "false" }
  })).authorized, false);
});

test("incorrect secret denies", async () => {
  assert.equal((await run({
    token: "Bearer " + "e".repeat(64)
  })).status, 401);
});

test("wrong tenant denies", async () => {
  assert.equal((await run({
    input: { wabaId: "999999999" }
  })).status, 403);
});

test("wrong phone denies", async () => {
  assert.equal((await run({
    input: { phoneNumber: "919999999999" }
  })).authorized, false);
});

test("unverified phone denies", async () => {
  assert.equal((await run({
    customer: { phoneVerifiedAt: null }
  })).authorized, false);
});

test("marketing opt-out denies", async () => {
  assert.equal((await run({
    customer: {
      communicationConsent: { marketingConsent: false }
    }
  })).authorized, false);
});

test("legacy consent without audit denies", async () => {
  assert.equal((await run({
    customer: {
      communicationConsent: { marketingConsent: true }
    }
  })).authorized, false);
});

test("missing processing approval denies", async () => {
  assert.equal((await run({
    approved: false
  })).authorized, false);
});

test("explicit CRM withdrawal denies", async () => {
  assert.equal((await run({
    customer: { crmProcessingOptOut: true }
  })).authorized, false);
});
