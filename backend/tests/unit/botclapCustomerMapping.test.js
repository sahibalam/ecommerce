"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");

const {
  normalizePhone,
  mapRegisteredCustomer,
  mapGuestCustomer
} = require("../../src/services/botclapCustomerMapping");

const customer = {
  _id: "aaaaaaaaaaaaaaaaaaaaaaaa",
  firstName: "Test",
  lastName: "Customer",
  email: "test@example.com",
  phoneNumber: "+919876543210",
  verifiedPhoneNumber: "+919876543210",
  phoneVerifiedAt: new Date(),
  role: "customer",
  isActive: true,
  passwordHash: "must-not-be-transferred"
};

const consent = {
  crmConsent: true,
  marketingConsent: false,
  recordedAt: new Date().toISOString()
};

test("normalizes international phone", () => {
  assert.equal(
    normalizePhone("+919876543210"),
    "919876543210"
  );
});

test("rejects malformed phone numbers", () => {
  for (const value of [
    "", null, 919876543210,
    "+0123456789", "+91abc1234567",
    "123", "+91 9876543210"
  ]) {
    assert.equal(normalizePhone(value), "");
  }
});

test("registration requires explicit CRM consent", () => {
  assert.equal(
    mapRegisteredCustomer(customer).eligible,
    false
  );
});

test("registered customer payload excludes credentials", () => {
  const result = mapRegisteredCustomer(customer, consent);

  assert.equal(result.eligible, true);
  assert.equal(result.payload.customerType, "registered");
  assert.equal(result.payload.marketingConsent, false);
  assert.equal("passwordHash" in result.payload, false);
});

test("missing phone skips synchronization", () => {
  assert.equal(
    mapRegisteredCustomer({
      ...customer,
      phoneNumber: ""
    }, consent).eligible,
    false
  );
});

test("inactive customer is rejected", () => {
  assert.equal(
    mapRegisteredCustomer({
      ...customer,
      isActive: false
    }, consent).eligible,
    false
  );
});

test("invalid consent timestamp is rejected", () => {
  assert.equal(
    mapRegisteredCustomer(customer, {
      ...consent,
      recordedAt: "invalid"
    }).eligible,
    false
  );
});

const guestOrder = {
  _id: "bbbbbbbbbbbbbbbbbbbbbbbb",
  customerId: null,
  paymentStatus: "paid",
  status: "confirmed",
  email: "guest@example.com",
  deliveryAddress: {
    recipientName: "Guest Customer",
    phoneNumber: "+919876543210",
    city: "Kolkata",
    state: "West Bengal",
    addressLine1: "Private address"
  }
};

test("paid guest order maps allowed fields only", () => {
  const result = mapGuestCustomer(guestOrder, consent);

  assert.equal(result.eligible, true);
  assert.equal(result.payload.customerType, "guest");
  assert.equal(result.payload.city, "Kolkata");
  assert.equal("addressLine1" in result.payload, false);
});

test("registered order cannot become guest contact", () => {
  assert.equal(
    mapGuestCustomer({
      ...guestOrder,
      customerId: customer._id
    }, consent).eligible,
    false
  );
});

test("refunded or cancelled guest orders are rejected", () => {
  assert.equal(
    mapGuestCustomer({
      ...guestOrder,
      paymentStatus: "refunded"
    }, consent).eligible,
    false
  );

  assert.equal(
    mapGuestCustomer({
      ...guestOrder,
      status: "cancelled"
    }, consent).eligible,
    false
  );
});


test("unverified customer cannot synchronize", () => {
  assert.equal(
    mapRegisteredCustomer({
      ...customer,
      verifiedPhoneNumber: "",
      phoneVerifiedAt: null
    }, consent).eligible,
    false
  );
});

test("changed phone requires fresh verification", () => {
  assert.equal(
    mapRegisteredCustomer({
      ...customer,
      phoneNumber: "+919876543211"
    }, consent).eligible,
    false
  );
});

test("phone verification timestamp is required", () => {
  assert.equal(
    mapRegisteredCustomer({
      ...customer,
      phoneVerifiedAt: null
    }, consent).eligible,
    false
  );
});

test("future phone verification timestamp is rejected", () => {
  assert.equal(
    mapRegisteredCustomer({
      ...customer,
      phoneVerifiedAt: new Date(Date.now() + 86400000)
    }, consent).eligible,
    false
  );
});

test("Firebase fictional test phone cannot synchronize", () => {
  assert.equal(
    mapRegisteredCustomer({
      ...customer,
      phoneNumber: "+16505550101",
      verifiedPhoneNumber: "+16505550101"
    }, consent).eligible,
    false
  );
});
