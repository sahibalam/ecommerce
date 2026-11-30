"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const mongoose = require("mongoose");

const {
  customerConsentSchema
} = require("../../src/validators/customerConsentValidation");

const {
  createConsentService,
  presentConsent
} = require("../../src/services/customerConsentService");

test("strict consent validation", () => {
  assert.equal(customerConsentSchema.safeParse({
    crmConsent: true,
    marketingConsent: false
  }).success, true);

  assert.equal(customerConsentSchema.safeParse({
    crmConsent: false,
    marketingConsent: true
  }).success, true);

  for (const input of [
    { crmConsent: "true", marketingConsent: false },
    { crmConsent: true },
    {
      crmConsent: true,
      marketingConsent: false,
      customerId: "another-customer"
    }
  ]) {
    assert.equal(
      customerConsentSchema.safeParse(input).success,
      false
    );
  }
});

test("legacy accounts default to no consent", () => {
  assert.deepEqual(presentConsent({}), {
    crmConsent: false,
    marketingConsent: false,
    recordedAt: null,
    policyVersion: ""
  });
});

function fixture() {
  const id = "a".repeat(24);
  const start = new Date(Date.now() - 60000);

  const customer = {
    communicationConsent: {
      crmConsent: true,
      marketingConsent: true,
      recordedAt: start,
      policyVersion: "v1"
    }
  };

  let writes = 0;
  let conflict = false;

  const service = createConsentService({
    CustomerModel: {
      findOne(filter) {
        assert.equal(filter._id, id);
        assert.equal(filter.isActive, true);
        assert.equal(filter.role, "customer");

        return {
          select() { return this; },
          async lean() { return customer; }
        };
      },

      findOneAndUpdate(filter, update) {
        writes++;
        assert.equal(filter._id, id);

        return {
          async lean() {
            if (conflict) return null;

            for (const [key, value] of
              Object.entries(update.$set)) {
              customer.communicationConsent[
                key.split(".")[1]
              ] = value;
            }

            return customer;
          }
        };
      }
    }
  });

  return {
    id,
    start,
    service,
    writes: () => writes,
    conflict: () => { conflict = true; }
  };
}

test("marketing withdrawal preserves CRM start date", async () => {
  const f = fixture();

  const result = await f.service.updateConsent(f.id, {
    crmConsent: true,
    marketingConsent: false
  });

  assert.equal(result.crmConsent, true);
  assert.equal(result.marketingConsent, false);
  assert.equal(result.recordedAt, f.start);
});

test("CRM withdrawal disables both permissions", async () => {
  const f = fixture();

  const result = await f.service.updateConsent(f.id, {
    crmConsent: false,
    marketingConsent: false
  });

  assert.equal(result.crmConsent, false);
  assert.equal(result.marketingConsent, false);
  assert.equal(f.writes(), 1);
});

test("unchanged preferences do not generate writes", async () => {
  const f = fixture();

  await f.service.updateConsent(f.id, {
    crmConsent: true,
    marketingConsent: true
  });

  assert.equal(f.writes(), 0);
});

test("concurrent preference changes return conflict", async () => {
  const f = fixture();

  f.conflict();

  await assert.rejects(
    f.service.updateConsent(f.id, {
      crmConsent: false,
      marketingConsent: false
    }),
    error => error.statusCode === 409
  );
});

test("database remains disconnected", () => {
  assert.equal(mongoose.connection.readyState, 0);
});
