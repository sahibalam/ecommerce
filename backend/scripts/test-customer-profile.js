const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const request = require("supertest");

const env = require("../src/config/env");
const app = require("../src/app");

const {
  connectDatabase,
  disconnectDatabase
} = require("../src/config/database");

const Customer = require("../src/models/Customer");
const CustomerSession = require("../src/models/CustomerSession");

const {
  hashPassword
} = require("../src/utils/customerPassword");

const {
  createCustomerSession
} = require("../src/services/customerSessionService");

const config = require("../src/config/customerAuth")();

const suffix = crypto.randomBytes(8).toString("hex");

const BASE = `/api/${env.API_VERSION}/customer`;
const ORIGIN = "http://localhost:5173";

const fixtureIds = [];
let safeDatabase = false;
let passed = 0;

function pass(message) {
  passed++;
  console.log(`PASS: ${message}`);
}

async function fixture(label, passwordHash) {
  const username = `qa_profile_${label}_${suffix}`;

  const customer = await Customer.create({
    username,
    email: `${username}@example.invalid`,
    firstName: `Original ${label}`,
    passwordHash,
    role: "customer",
    isActive: true,
    emailVerified: false
  });

  fixtureIds.push(customer._id);

  return customer;
}

async function cookie(customer) {
  const session = await createCustomerSession(customer);

  return `${config.cookies.accessTokenName}=${session.accessToken}`;
}

function patch(body, cookies, origin = ORIGIN) {
  let req = request(app)
    .patch(`${BASE}/profile`)
    .set("Content-Type", "application/json");

  if (origin) req = req.set("Origin", origin);
  if (cookies) req = req.set("Cookie", cookies);

  return req.send(body);
}

function status(response, expected) {
  assert.equal(
    response.status,
    expected,
    `Expected ${expected}, got ${response.status}: ${response.body?.code}`
  );
}

async function main() {
  assert.equal(env.NODE_ENV, "development");
  assert.equal(env.MONGODB_DB_NAME, "beauty_ecommerce_dev");

  const connection = await connectDatabase();

  assert.equal(connection.name, "beauty_ecommerce_dev");

  safeDatabase = true;

  pass("Development database safety");

  const passwordHash = await hashPassword(
    `Profile-QA-${crypto.randomBytes(24).toString("hex")}`
  );

  const customerA = await fixture("a", passwordHash);
  const customerB = await fixture("b", passwordHash);

  const cookieA = await cookie(customerA);
  const cookieB = await cookie(customerB);

  const payload = {
    firstName: "Updated",
    lastName: "Customer",
    phoneNumber: "+919876543210"
  };

  status(await patch(payload), 401);
  pass("Unauthenticated update rejected");

  status(
    await patch(payload, cookieA, null),
    403
  );

  pass("Missing origin rejected");

  status(
    await patch(
      payload,
      cookieA,
      "http://localhost:5174"
    ),
    403
  );

  pass("Admin origin rejected");

  const response = await patch(payload, cookieA);

  status(response, 200);

  const updated = response.body.data.customer;

  assert.equal(updated.id, String(customerA._id));
  assert.equal(updated.firstName, payload.firstName);
  assert.equal(updated.lastName, payload.lastName);
  assert.equal(updated.phoneNumber, payload.phoneNumber);

  pass("Authenticated profile update");

  assert.equal(updated.username, customerA.username);
  assert.equal(updated.email, customerA.email);
  assert.equal(updated.role, "customer");
  assert.equal(updated.emailVerified, false);
  assert.ok(!("passwordHash" in updated));

  pass("Protected fields unchanged and password hash excluded");

  const profile = await request(app)
    .get(`${BASE}/auth/profile`)
    .set("Origin", ORIGIN)
    .set("Cookie", cookieA);

  status(profile, 200);

  assert.equal(
    profile.body.data.customer.firstName,
    payload.firstName
  );

  pass("Existing session remains active");

  const other = await request(app)
    .get(`${BASE}/auth/profile`)
    .set("Origin", ORIGIN)
    .set("Cookie", cookieB);

  status(other, 200);

  assert.equal(
    other.body.data.customer.firstName,
    "Original b"
  );

  pass("Other customer profile unaffected");

  for (const forbidden of [
    { customerId: String(customerB._id) },
    { id: String(customerB._id) },
    { role: "owner" },
    { emailVerified: true },
    { email: "changed@example.invalid" },
    { username: "changed" },
    { passwordHash: "invalid" },
    { isActive: false },
    { $set: { role: "owner" } }
  ]) {
    status(
      await patch({ ...payload, ...forbidden }, cookieA),
      400
    );
  }

  pass("Mass assignment and cross-customer injection rejected");

  status(
    await patch({ ...payload, firstName: "" }, cookieA),
    400
  );

  pass("Invalid first name rejected");

  status(
    await patch({ ...payload, phoneNumber: "123" }, cookieA),
    400
  );

  pass("Invalid phone rejected");

  const cleared = await patch({
    firstName: " Updated ",
    lastName: "",
    phoneNumber: ""
  }, cookieA);

  status(cleared, 200);

  assert.equal(cleared.body.data.customer.firstName, "Updated");
  assert.equal(cleared.body.data.customer.lastName, "");
  assert.equal(cleared.body.data.customer.phoneNumber, "");

  pass("Optional fields can be cleared");

  const stored = await Customer.findById(customerA._id)
    .select("+passwordHash")
    .lean();

  assert.equal(stored.passwordHash, passwordHash);
  assert.equal(stored.username, customerA.username);
  assert.equal(stored.email, customerA.email);
  assert.equal(stored.emailVerified, false);
  assert.equal(stored.role, "customer");
  assert.equal(stored.isActive, true);
  assert.equal(stored.phoneNumber, "");

  pass("Database persistence and credential protection");

  await Customer.updateOne(
    { _id: customerA._id },
    { $set: { isActive: false } }
  );

  status(await patch(payload, cookieA), 401);

  pass("Inactive customer cannot update profile");

  console.log(`\nLIVE PROFILE TESTS: ${passed}/${passed} PASSED`);
}

async function cleanup() {
  try {
    if (safeDatabase && fixtureIds.length) {
      await CustomerSession.deleteMany({
        customerId: { $in: fixtureIds }
      });

      await Customer.deleteMany({
        _id: { $in: fixtureIds }
      });

      console.log("Temporary profile fixtures removed");
    }
  } finally {
    await disconnectDatabase();
  }
}

main()
  .finally(cleanup)
  .catch(error => {
    console.error("FAILED:", error.message);
    process.exitCode = 1;
  });
