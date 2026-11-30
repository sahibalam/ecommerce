"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");

const {
  evaluateProcessingAuthorization: evaluate
} = require(
  "../../src/services/botclapProcessingAuthorization"
);

const customer = {
  role: "customer",
  isActive: true,
  phoneNumber: "+919876543210",
  verifiedPhoneNumber: "+919876543210",
  phoneVerifiedAt: new Date(),
  communicationConsent: {
    crmConsent: false,
    marketingConsent: false,
    updatedAt: null
  }
};

const authorization = {
  enabled: true,
  policyVersion: "test-v2",
  approvalReference: "UNIT-TEST-ONLY",
  approvedAt: new Date(),
  purchaseHistoryAuthorized: true
};

const checked = {
  withdrawalChecked: true
};

test("authorization is disabled by default", () => {
  assert.equal(
    evaluate(customer, undefined, checked).authorized,
    false
  );
});

test("verified customer with valid authorization", () => {
  const result = evaluate(
    customer,
    authorization,
    checked
  );

  assert.equal(result.authorized, true);
  assert.equal(result.purchaseHistoryAuthorized, true);
  assert.equal(result.marketingAuthorized, false);
});

test("unverified customer is rejected", () => {
  assert.equal(
    evaluate({
      ...customer,
      verifiedPhoneNumber: "",
      phoneVerifiedAt: null
    }, authorization, checked).authorized,
    false
  );
});

test("changed phone number is rejected", () => {
  assert.equal(
    evaluate({
      ...customer,
      phoneNumber: "+919876543211"
    }, authorization, checked).authorized,
    false
  );
});

test("inactive customer is rejected", () => {
  assert.equal(
    evaluate({
      ...customer,
      isActive: false
    }, authorization, checked).authorized,
    false
  );
});

test("guest customer is rejected", () => {
  assert.equal(
    evaluate(null, authorization, checked).authorized,
    false
  );
});

test("existing withdrawal is respected", () => {
  assert.equal(
    evaluate(customer, authorization, {
      ...checked,
      existingOptOut: true
    }).authorized,
    false
  );
});

test("legacy explicit withdrawal is respected", () => {
  assert.equal(
    evaluate({
      ...customer,
      communicationConsent: {
        crmConsent: false,
        updatedAt: new Date()
      }
    }, authorization, checked).authorized,
    false
  );
});

test("missing withdrawal check blocks processing", () => {
  assert.equal(
    evaluate(customer, authorization).authorized,
    false
  );
});

test("purchase history requires separate authorization", () => {
  const result = evaluate(customer, {
    ...authorization,
    purchaseHistoryAuthorized: false
  }, checked);

  assert.equal(result.authorized, true);
  assert.equal(result.purchaseHistoryAuthorized, false);
});

test("marketing is never automatically authorized", () => {
  const result = evaluate({
    ...customer,
    communicationConsent: {
      crmConsent: true,
      marketingConsent: true
    }
  }, authorization, checked);

  assert.equal(result.marketingAuthorized, false);
});

test("missing approval reference blocks processing", () => {
  assert.equal(
    evaluate(customer, {
      ...authorization,
      approvalReference: ""
    }, checked).authorized,
    false
  );
});

test("future authorization date is rejected", () => {
  assert.equal(
    evaluate(customer, {
      ...authorization,
      approvedAt: new Date(Date.now() + 60000)
    }, checked).authorized,
    false
  );
});

test("fictional Firebase test number is rejected", () => {
  assert.equal(
    evaluate({
      ...customer,
      phoneNumber: "+16505550101",
      verifiedPhoneNumber: "+16505550101"
    }, authorization, checked).authorized,
    false
  );
});
