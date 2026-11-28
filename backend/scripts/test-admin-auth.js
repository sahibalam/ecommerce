
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const mongoose = require("mongoose");
const request = require("supertest");

const env = require("../src/config/env");
const db = require("../src/config/database");
const app = require("../src/app");

const Admin = require("../src/models/Admin");
const AdminSession = require("../src/models/AdminSession");
const AdminLoginAttempt = require("../src/models/AdminLoginAttempt");

const {
  hashPassword
} = require("../src/utils/adminPassword");

const {
  createRateLimitKey
} = require("../src/services/adminLoginRateLimit");

const adminId = new mongoose.Types.ObjectId();

const username =
  "api_test_" +
  crypto.randomBytes(8).toString("hex");

const password =
  crypto.randomBytes(24).toString("hex");

const origin = "http://localhost:5174";
const base = `/api/${env.API_VERSION}/admin/auth`;

const usernameKey = createRateLimitKey(
  "username",
  username
);

// Dedicated synthetic IP for isolated test requests.
const clientIp =
  "2001:db8:" +
  Array.from(
    { length: 6 },
    () => crypto.randomBytes(2).toString("hex")
  ).join(":");

const ipKey = createRateLimitKey(
  "ip",
  clientIp
);

// Simulate trusted API Gateway context in test only.
const testApp = require("express")();

testApp.use((req, res, next) => {
  req.apiGateway = {
    event: {
      requestContext: {
        http: {
          sourceIp: clientIp
        }
      }
    }
  };

  next();
});

testApp.use(app);

function post(path, body = {}, cookies) {
  const req = request(testApp)
    .post(base + path)
    .set("Origin", origin);

  if (cookies) {
    req.set("Cookie", cookies);
  }

  return req.send(body);
}

function getCookies(response) {
  const cookies = response.headers["set-cookie"];

  assert.ok(Array.isArray(cookies));
  assert.equal(cookies.length, 2);

  for (const cookie of cookies) {
    assert.ok(cookie.includes("HttpOnly"));
    assert.ok(cookie.includes("SameSite=Lax"));
  }

  return cookies.map(
    cookie => cookie.split(";")[0]
  );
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

  const connection = await db.connectDatabase();

  assert.equal(
    connection.name,
    "beauty_ecommerce_dev"
  );

  console.log("Database Safety Check: PASS");

  try {
    await Admin.create({
      _id: adminId,
      username,
      email: username + "@example.test",
      fullName: "Temporary API Test Admin",
      passwordHash: await hashPassword(password),
      role: "owner",
      isActive: true
    });

    await request(testApp)
      .get(base + "/profile")
      .expect(401);

    console.log("Unauthorized Profile Rejection: PASS");

    await request(testApp)
      .post(base + "/login")
      .send({ username, password })
      .expect(403);

    console.log("Missing Origin Rejection: PASS");

    await request(testApp)
      .post(base + "/login")
      .set("Origin", "http://localhost:5173")
      .send({ username, password })
      .expect(403);

    console.log("Storefront Origin Rejection: PASS");

    await post("/login", {})
      .expect(400);

    console.log("Invalid Login Input Rejection: PASS");

    const wrong = await post("/login", {
      username,
      password: "incorrect-password"
    }).expect(401);

    assert.equal(
      wrong.body.code,
      "INVALID_ADMIN_CREDENTIALS"
    );

    console.log("Incorrect Password Rejection: PASS");

    const login = await post("/login", {
      username,
      password
    }).expect(200);

    const firstCookies = getCookies(login);

    assert.equal(
      login.body.data.admin.id,
      String(adminId)
    );

    assert.equal(
      login.headers["cache-control"],
      "no-store"
    );

    const responseBody = JSON.stringify(login.body);

    for (const field of [
      "passwordHash",
      "accessToken",
      "refreshToken",
      "refreshTokenHash"
    ]) {
      assert.equal(
        responseBody.includes(field),
        false
      );
    }

    console.log("Valid Admin Login: PASS");
    console.log("Authentication Cookies: PASS");
    console.log("Sensitive Response Protection: PASS");

    const profile = await request(testApp)
      .get(base + "/profile")
      .set("Origin", origin)
      .set("Cookie", firstCookies)
      .expect(200);

    assert.equal(
      profile.body.data.admin.username,
      username
    );

    console.log("Authenticated Profile: PASS");

    await request(testApp)
      .get(base + "/profile")
      .set("Origin", "http://localhost:5173")
      .set("Cookie", firstCookies)
      .expect(403);

    console.log("Storefront Profile Rejection: PASS");

    const refreshed = await post(
      "/refresh",
      {},
      firstCookies
    ).expect(200);

    const newCookies = getCookies(refreshed);

    assert.notDeepEqual(
      firstCookies,
      newCookies
    );

    console.log("Refresh API: PASS");

    await post(
      "/refresh",
      {},
      firstCookies
    ).expect(401);

    console.log("Old Refresh Token Rejection: PASS");

    await request(testApp)
      .get(base + "/profile")
      .set("Origin", origin)
      .set("Cookie", newCookies)
      .expect(200);

    console.log("Refreshed Access Token: PASS");

    const logout = await post(
      "/logout",
      {},
      newCookies
    ).expect(200);

    assert.equal(
      logout.headers["set-cookie"].length,
      2
    );

    console.log("Logout API: PASS");

    await request(testApp)
      .get(base + "/profile")
      .set("Cookie", newCookies)
      .expect(401);

    await post(
      "/refresh",
      {},
      newCookies
    ).expect(401);

    console.log("Logged-out Token Rejection: PASS");

    const deviceOne = getCookies(
      await post("/login", {
        username,
        password
      }).expect(200)
    );

    const deviceTwo = getCookies(
      await post("/login", {
        username,
        password
      }).expect(200)
    );

    const allLogout = await post(
      "/logout-all",
      {},
      deviceOne
    ).expect(200);

    assert.equal(
      allLogout.body.data.revokedSessions,
      2
    );

    for (const cookies of [deviceOne, deviceTwo]) {
      await request(testApp)
        .get(base + "/profile")
        .set("Cookie", cookies)
        .expect(401);
    }

    console.log("All Device Logout API: PASS");

    // Four login attempts have already been consumed.
    for (
      let i = 4;
      i < env.ADMIN_LOGIN_MAX_ATTEMPTS;
      i++
    ) {
      await post("/login", {
        username,
        password: "incorrect-password"
      }).expect(401);
    }

    const limited = await post("/login", {
      username,
      password
    }).expect(429);

    assert.ok(
      Number(limited.headers["retry-after"]) > 0
    );

    console.log("Login API Rate Limiting: PASS");

  } finally {
    try {
      await AdminSession.deleteMany({ adminId });

      await Admin.deleteOne({
        _id: adminId,
        username
      });

      await AdminLoginAttempt.deleteMany({
        key: {
          $in: [usernameKey, ipKey]
        }
      });

      assert.equal(
        await AdminSession.countDocuments({
          adminId
        }),
        0
      );

      assert.equal(
        await Admin.countDocuments({
          _id: adminId
        }),
        0
      );

      assert.equal(
        await AdminLoginAttempt.countDocuments({
          key: {
            $in: [usernameKey, ipKey]
          }
        }),
        0
      );

      console.log("Temporary Test Data Cleanup: PASS");

    } finally {
      await db.disconnectDatabase();
    }
  }
}

main().catch(async error => {
  console.error("API Test Failed:", error.name);
  console.error("Error Code:", error.code || "N/A");

  if (error.code === "ERR_ASSERTION") {
    console.error(
      "Assertion Location:",
      error.stack?.split("\n").find(
        line => line.includes("test-admin-auth.js")
      )
    );
  } else if (error.name === "Error") {
    console.error(
      String(error.message).replace(
        /mongodb(?:\+srv)?:\/\/[^\s]+/gi,
        "[REDACTED_URI]"
      )
    );
  }

  await db.disconnectDatabase();

  process.exitCode = 1;
});
