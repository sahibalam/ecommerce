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
const Session = require("../src/models/CustomerSession");
const Address = require("../src/models/CustomerAddress");

const {
  hashPassword
} = require("../src/utils/customerPassword");

const {
  createCustomerSession
} = require("../src/services/customerSessionService");

const config = require("../src/config/customerAuth")();

const BASE = `/api/${env.API_VERSION}/customer/addresses`;
const ORIGIN = "http://localhost:5173";

const suffix = crypto.randomBytes(8).toString("hex");

const fixtureIds = [];

let safeDatabase = false;
let passed = 0;

function pass(message) {
  passed++;
  console.log(`PASS: ${message}`);
}

async function fixture(label, passwordHash) {
  const username = `qa_address_${label}_${suffix}`;

  const customer = await Customer.create({
    username,
    email: `${username}@example.invalid`,
    firstName: "Address QA",
    passwordHash
  });

  fixtureIds.push(customer._id);

  const session = await createCustomerSession(customer);

  return {
    id: customer._id,
    cookie:
      `${config.cookies.accessTokenName}=${session.accessToken}`
  };
}

function api(method, path, cookie, body, origin = ORIGIN) {
  let req = request(app)[method](`${BASE}${path}`)
    .set("Content-Type", "application/json");

  if (origin) req = req.set("Origin", origin);
  if (cookie) req = req.set("Cookie", cookie);

  return body === undefined ? req : req.send(body);
}

function expect(response, status) {
  assert.equal(
    response.status,
    status,
    `Expected ${status}, got ${response.status}: ${response.body?.code}`
  );

  return response.body.data;
}

const payload = {
  label: "Home",
  recipientName: "Test Customer",
  phoneNumber: "+919876543210",
  addressLine1: "123 Sample Building",
  addressLine2: "Sample Locality",
  city: "Kolkata",
  state: "West Bengal",
  pincode: "700001",
  country: "India",
  isDefault: false
};

async function list(customer) {
  return expect(
    await api("get", "", customer.cookie),
    200
  ).addresses;
}

async function main() {
  assert.equal(env.NODE_ENV, "development");

  assert.equal(
    env.MONGODB_DB_NAME,
    "beauty_ecommerce_dev"
  );

  assert.equal(
    new URL(env.MONGODB_URI).username,
    "beauty_ecommerce_dev_user"
  );

  const connection = await connectDatabase();

  assert.equal(connection.name, "beauty_ecommerce_dev");

  safeDatabase = true;

  pass("Development database safety");

  const hash = await hashPassword(
    `Address-QA-${crypto.randomBytes(24).toString("hex")}`
  );

  const a = await fixture("a", hash);
  const b = await fixture("b", hash);

  expect(await api("get", ""), 401);
  pass("Unauthenticated list rejected");

  expect(await api("post", "", "", payload), 401);
  pass("Unauthenticated create rejected");

  expect(await api(
    "post", "", a.cookie, payload, null
  ), 403);

  pass("Missing origin rejected");

  expect(await api(
    "post", "", a.cookie, payload,
    "http://localhost:5174"
  ), 403);

  pass("Admin origin rejected");

  assert.equal((await list(a)).length, 0);
  pass("Initial address book empty");

  const first = expect(await api(
    "post", "", a.cookie, payload
  ), 201).address;

  assert.equal(first.isDefault, true);
  assert.ok(!("customerId" in first));

  pass("First address automatically default");

  const second = expect(await api(
    "post", "", a.cookie,
    { ...payload, label: "Office" }
  ), 201).address;

  assert.equal(second.isDefault, false);
  pass("Second address created");

  expect(await api(
    "get", `/${first.id}`, a.cookie
  ), 200);

  pass("Owned address readable");

  expect(await api(
    "get", `/${first.id}`, b.cookie
  ), 404);

  expect(await api(
    "patch", `/${first.id}`, b.cookie, payload
  ), 404);

  expect(await api(
    "patch", `/${first.id}/default`, b.cookie, {}
  ), 404);

  expect(await api(
    "delete", `/${first.id}`, b.cookie, {}
  ), 404);

  assert.equal((await list(b)).length, 0);

  pass("Cross-customer access blocked");

  expect(await api(
    "post", "", a.cookie,
    { ...payload, customerId: String(b.id) }
  ), 400);

  pass("Ownership injection rejected");

  expect(await api(
    "post", "", a.cookie,
    { ...payload, pincode: "123" }
  ), 400);

  pass("Invalid PIN rejected");

  expect(await api(
    "get", "/invalid-id", a.cookie
  ), 400);

  pass("Invalid address ID rejected");

  expect(await api(
    "patch", `/${second.id}`, a.cookie,
    { ...payload, label: "Office", city: "Howrah" }
  ), 200);

  pass("Address editing");

  expect(await api(
    "patch", `/${second.id}/default`, a.cookie, {}
  ), 200);

  let addresses = await list(a);

  assert.equal(
    addresses.filter(x => x.isDefault).length,
    1
  );

  assert.equal(addresses[0].id, second.id);

  pass("Default address switching");

  expect(await api(
    "patch", `/${second.id}`, a.cookie,
    { ...payload, label: "Office", isDefault: false }
  ), 200);

  assert.equal((await list(a))[0].id, second.id);

  pass("Editing cannot unset the only default");

  expect(await api(
    "delete", `/${second.id}`, a.cookie, {}
  ), 200);

  addresses = await list(a);

  assert.equal(addresses.length, 1);
  assert.equal(addresses[0].id, first.id);
  assert.equal(addresses[0].isDefault, true);

  pass("Default automatically replaced after deletion");

  const parallel = await Promise.all(
    Array.from({ length: 10 }, (_, i) =>
      api("post", "", a.cookie, {
        ...payload,
        addressLine1: `Concurrent building ${i}`,
        isDefault: true
      })
    )
  );

  assert.equal(
    parallel.filter(r => r.status === 201).length,
    9
  );

  assert.equal(
    parallel.filter(r => r.status === 409).length,
    1
  );

  addresses = await list(a);

  assert.equal(addresses.length, 10);

  assert.equal(
    addresses.filter(x => x.isDefault).length,
    1
  );

  pass("Concurrent creation preserves limit and unique default");

  expect(await api(
    "post", "", a.cookie, payload
  ), 409);

  pass("Maximum address limit enforced");

  const switches = await Promise.all(
    addresses.slice(0, 3).map(address =>
      api(
        "patch",
        `/${address.id}/default`,
        a.cookie,
        {}
      )
    )
  );

  for (const response of switches) {
    expect(response, 200);
  }

  assert.equal(
    (await list(a)).filter(x => x.isDefault).length,
    1
  );

  pass("Concurrent default switching");

  for (const address of await list(a)) {
    expect(await api(
      "delete", `/${address.id}`, a.cookie, {}
    ), 200);
  }

  assert.equal((await list(a)).length, 0);

  pass("All addresses can be removed");

  const recreated = expect(await api(
    "post", "", a.cookie, payload
  ), 201).address;

  assert.equal(recreated.isDefault, true);

  pass("First address after empty book becomes default");

  await Customer.updateOne(
    { _id: a.id },
    { $set: { isActive: false } }
  );

  expect(await api("get", "", a.cookie), 401);

  pass("Inactive customer rejected");

  console.log(`LIVE ADDRESS TESTS: ${passed} PASSED`);
}

async function cleanup() {
  try {
    if (safeDatabase && fixtureIds.length) {
      const filter = {
        customerId: { $in: fixtureIds }
      };

      await Address.deleteMany(filter);
      await Session.deleteMany(filter);

      await Customer.deleteMany({
        _id: { $in: fixtureIds }
      });

      console.log("Temporary address fixtures removed");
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
