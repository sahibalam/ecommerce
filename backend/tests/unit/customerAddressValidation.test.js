const test = require("node:test");
const assert = require("node:assert/strict");

const {
  customerAddressSchema: schema
} = require("../../src/validators/customerAddressValidation");

const states = require("../../src/constants/indianStates");

const valid = {
  label: "Home",
  recipientName: "Test Customer",
  phoneNumber: "+919876543210",
  addressLine1: "123 Sample Building",
  addressLine2: "Sample Locality",
  city: "Kolkata",
  state: "West Bengal",
  pincode: "700001"
};

test("accepts valid address", () => {
  const result = schema.parse(valid);

  assert.equal(result.country, "India");
  assert.equal(result.isDefault, false);
  assert.equal(result.landmark, "");
  assert.equal(result.alternatePhoneNumber, "");
});

test("supports all 36 states and union territories", () => {
  assert.equal(states.length, 36);

  for (const state of states) {
    assert.ok(schema.safeParse({
      ...valid, state
    }).success);
  }
});

test("accepts default address selection", () => {
  assert.equal(schema.parse({
    ...valid,
    isDefault: true
  }).isDefault, true);
});

const invalid = [
  ["invalid label", { label: "Unknown" }],
  ["empty recipient", { recipientName: "" }],
  ["empty phone", { phoneNumber: "" }],
  ["invalid phone", { phoneNumber: "123" }],
  ["invalid alternate phone", { alternatePhoneNumber: "123" }],
  ["empty building", { addressLine1: "" }],
  ["empty locality", { addressLine2: "" }],
  ["empty city", { city: "" }],
  ["invalid state", { state: "Unknown" }],
  ["short PIN", { pincode: "70001" }],
  ["long PIN", { pincode: "7000011" }],
  ["zero-leading PIN", { pincode: "000001" }],
  ["numeric PIN", { pincode: 700001 }],
  ["invalid country", { country: "USA" }],
  ["invalid default", { isDefault: "true" }],
  ["ownership injection", { customerId: "another" }],
  ["ID injection", { _id: "another" }],
  ["role injection", { role: "owner" }],
  ["operator injection", { $set: { isDefault: true } }]
];

for (const [name, patch] of invalid) {
  test(`rejects ${name}`, () => {
    assert.equal(schema.safeParse({
      ...valid,
      ...patch
    }).success, false);
  });
}
