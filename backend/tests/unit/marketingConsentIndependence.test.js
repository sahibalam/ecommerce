"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");

const {
  customerConsentSchema
} = require("../../src/validators/customerConsentValidation");

const {
  presentConsent,
  createConsentService
} = require("../../src/services/customerConsentService");

test("marketing opt-in does not require CRM consent", () => {
  assert.equal(customerConsentSchema.safeParse({
    crmConsent: false,
    marketingConsent: true
  }).success, true);
});

test("marketing opt-out remains valid", () => {
  assert.equal(customerConsentSchema.safeParse({
    crmConsent: false,
    marketingConsent: false
  }).success, true);
});

test("CRM and marketing remain independently readable", () => {
  const result = presentConsent({
    communicationConsent: {
      crmConsent: false,
      marketingConsent: true
    }
  });

  assert.equal(result.crmConsent, false);
  assert.equal(result.marketingConsent, true);
});

test("marketing defaults to false", () => {
  assert.equal(presentConsent({}).marketingConsent, false);
});

test("invalid marketing consent rejected", () => {
  assert.equal(customerConsentSchema.safeParse({
    crmConsent: false,
    marketingConsent: "true"
  }).success, false);
});

test("unknown consent fields rejected", () => {
  assert.equal(customerConsentSchema.safeParse({
    crmConsent: false,
    marketingConsent: true,
    adminOverride: true
  }).success, false);
});

function mockService(previous) {
  let captured;

  const service = createConsentService({
    CustomerModel: {
      findOne() {
        return {
          select() { return this; },
          async lean() {
            return {
              communicationConsent: previous
            };
          }
        };
      },

      findOneAndUpdate(filter, update) {
        captured = update.$set;

        return {
          async lean() {
            return {
              communicationConsent: {
                ...previous,
                crmConsent:
                  captured["communicationConsent.crmConsent"],
                marketingConsent:
                  captured["communicationConsent.marketingConsent"]
              }
            };
          }
        };
      }
    }
  });

  return {
    service,
    captured: () => captured
  };
}

test("marketing opt-in does not create CRM withdrawal timestamp", async () => {
  const mock = mockService({
    crmConsent: false,
    marketingConsent: false,
    updatedAt: null
  });

  const result = await mock.service.updateConsent(
    "a".repeat(24),
    {
      crmConsent: false,
      marketingConsent: true
    }
  );

  assert.equal(result.marketingConsent, true);

  assert.equal(
    Object.hasOwn(
      mock.captured(),
      "communicationConsent.updatedAt"
    ),
    false
  );
});

test("explicit CRM withdrawal retains timestamp", async () => {
  const mock = mockService({
    crmConsent: true,
    marketingConsent: false
  });

  await mock.service.updateConsent(
    "a".repeat(24),
    {
      crmConsent: false,
      marketingConsent: false
    }
  );

  assert.ok(
    mock.captured()["communicationConsent.updatedAt"]
      instanceof Date
  );
});
