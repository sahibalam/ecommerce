const test = require("node:test");
const assert = require("node:assert/strict");

const {
  registrationSchema
} = require("../../src/validators/customerAuthValidation");

const valid = {
  firstName: "Test",
  lastName: "Customer",
  username: "TestCustomer",
  email: "TEST@example.invalid",
  password: "Customer-Test-2026",
  confirmPassword: "Customer-Test-2026"
};

test("Valid customer registration", () => {
  const result = registrationSchema.parse(valid);

  assert.equal(result.username, "testcustomer");
  assert.equal(result.email, "test@example.invalid");
  assert.equal(result.phoneNumber, "");
});

const invalid = [
  ["Missing first name", { firstName: "" }],
  ["Invalid username", { username: "a" }],
  ["Username spaces", { username: "test user" }],
  ["Invalid email", { email: "invalid" }],
  ["Short password", { password: "short" }],
  ["Long password", { password: "a".repeat(73) }],
  ["Password mismatch", { confirmPassword: "wrong" }],
  ["Invalid phone", { phoneNumber: "123" }],
  ["Role injection", { role: "owner" }],
  ["Verification injection", { emailVerified: true }],
  ["Password hash injection", { passwordHash: "fake" }],
  ["Account status injection", { isActive: true }]
];

for (const [name, fields] of invalid) {
  test(name, () => {
    assert.equal(
      registrationSchema.safeParse({
        ...valid,
        ...fields
      }).success,
      false
    );
  });
}

test("Optional last name", () => {
  const { lastName, ...input } = valid;

  assert.equal(
    registrationSchema.parse(input).lastName,
    ""
  );
});

test("International phone number", () => {
  assert.equal(
    registrationSchema.parse({
      ...valid,
      phoneNumber: "+919876543210"
    }).phoneNumber,
    "+919876543210"
  );
});
