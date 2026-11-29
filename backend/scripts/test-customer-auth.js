const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const request = require("supertest");

const env = require("../src/config/env");

const {
  connectDatabase,
  disconnectDatabase
} = require("../src/config/database");

const Customer = require("../src/models/Customer");
const CustomerSession = require("../src/models/CustomerSession");

const app = require("../src/app");

const BASE = `/api/${env.API_VERSION}/customer/auth`;
const ADMIN = `/api/${env.API_VERSION}/admin/auth`;

const ORIGIN = "http://localhost:5173";
const ADMIN_ORIGIN = "http://localhost:5174";

const suffix = crypto.randomBytes(8).toString("hex");

const username = `qa_${suffix}`;
const email = `${username}@example.invalid`;

const password = "Customer-QA-" +
  crypto.randomBytes(12).toString("hex");

const newPassword = "Updated-QA-" +
  crypto.randomBytes(12).toString("hex");

let passed = 0;
let customerId = null;
let fixtureOwned = false;

function check(name, condition) {
  assert.ok(condition, name);
  passed++;
  console.log(`PASS ${passed}: ${name}`);
}

function status(name, response, expected) {
  if (response.status !== expected) {
    console.error("Failed request:", {
      test: name,
      expected,
      actual: response.status,
      code: response.body?.code,
      message: response.body?.message
    });
  }

  check(name, response.status === expected);
}

function post(path, body = {}, cookies = "", origin = ORIGIN) {
  const req = request(app)
    .post(BASE + path)
    .set("Origin", origin)
    .set("Content-Type", "application/json");

  if (cookies) req.set("Cookie", cookies);

  return req.send(body);
}

function profile(cookies = "") {
  const req = request(app)
    .get(BASE + "/profile")
    .set("Origin", ORIGIN);

  if (cookies) req.set("Cookie", cookies);

  return req;
}

function getCookies(response) {
  const headers = response.headers["set-cookie"] || [];

  return headers
    .map(value => value.split(";")[0])
    .join("; ");
}

function publicCustomer(response) {
  return response.body?.data?.customer;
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

  check("Development database safety", true);

  assert.equal(
    await Customer.countDocuments({
      $or: [{ username }, { email }]
    }),
    0
  );

  fixtureOwned = true;

  const registration = {
    firstName: "QA",
    lastName: "Customer",
    username,
    email,
    password,
    confirmPassword: password
  };

  status(
    "Unauthenticated profile rejected",
    await profile(),
    401
  );

  status(
    "Admin origin rejected by customer API",
    await post("/register", registration, "", ADMIN_ORIGIN),
    403
  );

  const created = await post("/register", registration);

  status("Customer registration", created, 201);

  const customer = publicCustomer(created);

  check("Customer response available", Boolean(customer));

  customerId = customer.id;

  check("Correct customer role", customer.role === "customer");

  check(
    "Email initially unverified",
    customer.emailVerified === false
  );

  check(
    "Password hash not exposed",
    !Object.hasOwn(customer, "passwordHash")
  );

  const originalCookies = getCookies(created);

  check(
    "Separate customer access cookie",
    originalCookies.includes("customer_access_token=")
  );

  check(
    "Separate customer refresh cookie",
    originalCookies.includes("customer_refresh_token=")
  );

  check(
    "HTTP-only cookies",
    created.headers["set-cookie"].every(
      value => /;\s*HttpOnly/i.test(value)
    )
  );

  const stored = await Customer.findById(customerId)
    .select("+passwordHash")
    .lean();

  check(
    "Password stored as bcrypt hash",
    /^\$2[aby]\$12\$/.test(stored.passwordHash)
  );

  status(
    "Authenticated customer profile",
    await profile(originalCookies),
    200
  );

  status(
    "Duplicate registration rejected",
    await post("/register", registration),
    409
  );

  status(
    "Invalid password rejected",
    await post("/login", {
      username,
      password: "Invalid-QA-Password"
    }),
    401
  );

  const login = await post("/login", {
    username,
    password
  });

  status("Customer login", login, 200);

  const loginCookies = getCookies(login);

  const refreshed = await post(
    "/refresh",
    {},
    loginCookies
  );

  status("Customer session refresh", refreshed, 200);

  const refreshedCookies = getCookies(refreshed);

  check(
    "Session cookies rotated",
    refreshedCookies !== loginCookies
  );

  status(
    "Old refresh token rejected",
    await post("/refresh", {}, loginCookies),
    401
  );

  status(
    "Refreshed access token works",
    await profile(refreshedCookies),
    200
  );

  const adminResponse = await request(app)
    .get(ADMIN + "/profile")
    .set("Origin", ADMIN_ORIGIN)
    .set("Cookie", refreshedCookies);

  status(
    "Customer cookies cannot access admin API",
    adminResponse,
    401
  );

  const customerAccess = refreshedCookies
    .split("; ")
    .find(value =>
      value.startsWith("customer_access_token=")
    );

  assert.ok(customerAccess);

  const renamed = customerAccess.replace(
    "customer_access_token=",
    "admin_access_token="
  );

  status(
    "Renamed customer token rejected by admin API",
    await request(app)
      .get(ADMIN + "/profile")
      .set("Origin", ADMIN_ORIGIN)
      .set("Cookie", renamed),
    401
  );

  status(
    "Incorrect current password rejected",
    await post("/change-password", {
      currentPassword: "Wrong-QA-Password",
      newPassword,
      confirmPassword: newPassword
    }, refreshedCookies),
    401
  );

  status(
    "Customer password change",
    await post("/change-password", {
      currentPassword: password,
      newPassword,
      confirmPassword: newPassword
    }, refreshedCookies),
    200
  );

  status(
    "Previous access token invalidated",
    await profile(refreshedCookies),
    401
  );

  status(
    "Previous refresh token invalidated",
    await post("/refresh", {}, refreshedCookies),
    401
  );

  status(
    "Registration session invalidated",
    await profile(originalCookies),
    401
  );

  status(
    "Old password rejected",
    await post("/login", { username, password }),
    401
  );

  const updatedLogin = await post("/login", {
    username,
    password: newPassword
  });

  status("New password accepted", updatedLogin, 200);

  const updatedCookies = getCookies(updatedLogin);

  status(
    "Customer logout",
    await post("/logout", {}, updatedCookies),
    200
  );

  status(
    "Logged-out access rejected",
    await profile(updatedCookies),
    401
  );

  const sessionA = await post("/login", {
    username,
    password: newPassword
  });

  status("First additional session", sessionA, 200);

  const sessionB = await post("/login", {
    username,
    password: newPassword
  });

  status("Second additional session", sessionB, 200);

  status(
    "Logout all sessions",
    await post("/logout-all", {}, getCookies(sessionA)),
    200
  );

  status(
    "First session revoked",
    await profile(getCookies(sessionA)),
    401
  );

  status(
    "Second session revoked",
    await profile(getCookies(sessionB)),
    401
  );

  console.log(`\nLIVE API CHECKS PASSED: ${passed}`);
}

async function run() {
  try {
    await main();
  } finally {
    try {
      if (fixtureOwned) {
        const fixture = await Customer.findOne({
          username,
          email
        }).lean();

        if (fixture) {
          await CustomerSession.deleteMany({
            customerId: fixture._id
          });

          await Customer.deleteOne({
            _id: fixture._id,
            username,
            email
          });
        }

        console.log("Temporary customer cleanup: PASS");
      }
    } finally {
      await disconnectDatabase();
    }
  }
}

run().catch(error => {
  console.error("LIVE TEST FAILED:", error.message);
  process.exitCode = 1;
});
