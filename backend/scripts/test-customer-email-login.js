const assert = require("node:assert/strict");
const crypto = require("node:crypto");

const env = require("../src/config/env");

const {
  connectDatabase,
  disconnectDatabase
} = require("../src/config/database");

const Customer = require("../src/models/Customer");
const CustomerSession = require("../src/models/CustomerSession");
const CustomerLoginAttempt = require("../src/models/CustomerLoginAttempt");

const {
  hashPassword
} = require("../src/utils/customerPassword");

const {
  loginCustomer
} = require("../src/services/customerLoginService");

const {
  createRateLimitKey
} = require("../src/services/customerLoginRateLimit");

const getCustomerAuthConfig = require("../src/config/customerAuth");

const suffix = crypto.randomBytes(8).toString("hex");

const username = `qa_email_${suffix}`;
const email = `${username}@example.invalid`;

const password =
  `Customer-QA-${crypto.randomBytes(16).toString("hex")}`;

const missingEmail =
  `missing_${suffix}@example.invalid`;

const missingUsername =
  `missing_${suffix}`;

const keys = new Set();

let customerId = null;
let passed = 0;

function pass(message) {
  passed++;
  console.log(`PASS: ${message}`);
}

function clientIp() {
  const ip = `qa-email-login-${crypto.randomUUID()}`;

  keys.add(createRateLimitKey("ip", ip));

  return ip;
}

async function login(identifier, secret = password) {
  return loginCustomer({
    username: identifier,
    password: secret,
    clientIp: clientIp()
  });
}

async function reject(identifier, secret, status, code) {
  await assert.rejects(
    () => login(identifier, secret),
    error =>
      error.statusCode === status &&
      error.code === code
  );
}

async function main() {
  assert.equal(env.NODE_ENV, "development");
  assert.equal(
    env.MONGODB_DB_NAME,
    "beauty_ecommerce_dev"
  );

  const connection = await connectDatabase();

  assert.equal(
    connection.name,
    "beauty_ecommerce_dev"
  );

  pass("Development database safety");

  const customer = await Customer.create({
    username,
    email,
    firstName: "Email Login QA",
    passwordHash: await hashPassword(password),
    role: "customer",
    isActive: true,
    emailVerified: false
  });

  customerId = customer._id;

  const accountKey =
    createRateLimitKey("username", username);

  keys.add(accountKey);

  keys.add(
    createRateLimitKey("email", missingEmail)
  );

  keys.add(
    createRateLimitKey("username", missingUsername)
  );

  const first = await login(username);

  assert.equal(
    first.customer.id,
    String(customerId)
  );

  pass("Username login");

  const second = await login(email);

  assert.equal(
    second.customer.id,
    String(customerId)
  );

  pass("Email login");

  const third = await login(
    `  ${email.toUpperCase()}  `
  );

  assert.equal(
    third.customer.id,
    String(customerId)
  );

  pass("Uppercase email and whitespace normalization");

  const attempts = await CustomerLoginAttempt.findOne({
    key: accountKey
  }).lean();

  assert.equal(attempts.attempts, 3);

  pass("Username and email share one account counter");

  await CustomerLoginAttempt.deleteOne({
    key: accountKey
  });

  await reject(
    username,
    "Wrong-password-2026",
    401,
    "INVALID_CUSTOMER_CREDENTIALS"
  );

  pass("Wrong username password rejected");

  await reject(
    email,
    "Wrong-password-2026",
    401,
    "INVALID_CUSTOMER_CREDENTIALS"
  );

  pass("Wrong email password rejected");

  await reject(
    missingEmail,
    password,
    401,
    "INVALID_CUSTOMER_CREDENTIALS"
  );

  pass("Unregistered email rejected");

  await reject(
    missingUsername,
    password,
    401,
    "INVALID_CUSTOMER_CREDENTIALS"
  );

  pass("Unregistered username rejected");

  await reject(
    "invalid@email",
    password,
    400,
    "INVALID_LOGIN_INPUT"
  );

  pass("Malformed email rejected");

  await reject(
    { $ne: null },
    password,
    400,
    "INVALID_LOGIN_INPUT"
  );

  pass("Object injection rejected");

  await reject(
    email,
    "a".repeat(73),
    400,
    "INVALID_LOGIN_INPUT"
  );

  pass("Password byte limit retained");

  await CustomerLoginAttempt.deleteOne({
    key: accountKey
  });

  const config = getCustomerAuthConfig();

  for (
    let index = 0;
    index < config.loginMaxAttempts;
    index++
  ) {
    await reject(
      index % 2 === 0 ? username : email,
      "Wrong-password-2026",
      401,
      "INVALID_CUSTOMER_CREDENTIALS"
    );
  }

  await reject(
    email,
    password,
    429,
    "CUSTOMER_LOGIN_RATE_LIMITED"
  );

  pass("Alternating username and email cannot bypass rate limit");

  await CustomerLoginAttempt.deleteOne({
    key: accountKey
  });

  await Customer.updateOne(
    { _id: customerId },
    { $set: { isActive: false } }
  );

  await reject(
    email,
    password,
    401,
    "INVALID_CUSTOMER_CREDENTIALS"
  );

  pass("Inactive customer rejected");

  console.log(`\nLIVE EMAIL LOGIN TESTS: ${passed}/${passed} PASSED`);
}

async function cleanup() {
  if (customerId) {
    await CustomerSession.deleteMany({
      customerId
    });

    await Customer.deleteOne({
      _id: customerId,
      username,
      email
    });
  }

  if (keys.size) {
    await CustomerLoginAttempt.deleteMany({
      key: { $in: [...keys] }
    });
  }

  await disconnectDatabase();

  console.log("Temporary test data cleaned up");
}

main()
  .finally(cleanup)
  .catch(error => {
    console.error("FAILED:", error.message);
    process.exitCode = 1;
  });
