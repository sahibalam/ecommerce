const test = require("node:test");
const assert = require("node:assert/strict");

const {
  customerProfileSchema: schema
} = require("../../src/validators/customerProfileValidation");

const valid = {
  firstName: "Test",
  lastName: "Customer",
  phoneNumber: "+919876543210"
};

test("accepts valid profile details", () => {
  assert.deepEqual(schema.parse(valid), valid);
});

test("normalizes surrounding whitespace", () => {
  assert.deepEqual(schema.parse({
    firstName: " Test ",
    lastName: " Customer ",
    phoneNumber: " +919876543210 "
  }), valid);
});

test("accepts optional fields as empty strings", () => {
  assert.ok(schema.safeParse({
    firstName: "Test",
    lastName: "",
    phoneNumber: ""
  }).success);
});

const invalid = [
  ["empty first name", { firstName: "" }],
  ["blank first name", { firstName: "   " }],
  ["long first name", { firstName: "a".repeat(81) }],
  ["long last name", { lastName: "a".repeat(81) }],
  ["invalid phone", { phoneNumber: "9876543210" }],
  ["invalid phone country code", { phoneNumber: "+0123456789" }],
  ["phone too long", { phoneNumber: "+1234567890123456" }],
  ["null name", { firstName: null }],
  ["numeric name", { firstName: 123 }],
  ["customer ID injection", { customerId: "another-customer" }],
  ["role escalation", { role: "owner" }],
  ["email modification", { email: "changed@example.invalid" }],
  ["username modification", { username: "changed" }],
  ["password modification", { passwordHash: "invalid" }],
  ["verification escalation", { emailVerified: true }],
  ["account status modification", { isActive: false }],
  ["MongoDB operator injection", { $set: { role: "owner" } }]
];

for (const [name, patch] of invalid) {
  test(`rejects ${name}`, () => {
    assert.equal(
      schema.safeParse({ ...valid, ...patch }).success,
      false
    );
  });
}

test("requires complete editable profile fields", () => {
  assert.equal(
    schema.safeParse({ firstName: "Test" }).success,
    false
  );
});
