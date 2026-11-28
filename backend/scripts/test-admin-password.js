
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
  hashPassword,
  verifyPassword
} = require("../src/utils/adminPassword");

const {
  createAdminSession,
  authenticateAdminSession
} = require("../src/services/adminSessionService");

const {
  createRateLimitKey
} = require("../src/services/adminLoginRateLimit");

const adminId = new mongoose.Types.ObjectId();

const username =
  "password_test_" +
  crypto.randomBytes(8).toString("hex");

const oldPassword =
  crypto.randomBytes(24).toString("hex");

const newPassword =
  crypto.randomBytes(24).toString("hex");

const origin = "http://localhost:5174";
const base = `/api/${env.API_VERSION}/admin/auth`;

const clientIp =
  "2001:db8:" +
  Array.from(
    { length: 6 },
    () => crypto.randomBytes(2).toString("hex")
  ).join(":");

const attemptKeys = [
  createRateLimitKey("username", username),
  createRateLimitKey("ip", clientIp),
  createRateLimitKey("password-change", adminId)
];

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

function post(path, body, cookies) {
  const req = request(testApp)
    .post(base + path)
    .set("Origin", origin);

  if (cookies) {
    req.set("Cookie", cookies);
  }

  return req.send(body || {});
}

function extractCookies(response) {
  const cookies = response.headers["set-cookie"];

  assert.ok(Array.isArray(cookies));
  assert.equal(cookies.length, 2);

  return cookies.map(
    cookie => cookie.split(";")[0]
  );
}

async function login(password) {
  const response = await post("/login", {
    username,
    password
  }).expect(200);

  return extractCookies(response);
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

  const existingOwnerCount =
    await Admin.countDocuments({
      role: "owner"
    });

  try {
    await Admin.create({
      _id: adminId,
      username,
      email: username + "@example.test",
      fullName: "Temporary Password Test Admin",
      passwordHash: await hashPassword(oldPassword),
      passwordChangedAt: new Date(),
      role: "owner",
      isActive: true
    });

    const deviceOne = await login(oldPassword);
    const deviceTwo = await login(oldPassword);

    console.log("Two Active Admin Sessions: PASS");

    const staleAdmin = await Admin.findById(
      adminId
    ).lean();

    const validBody = {
      currentPassword: oldPassword,
      newPassword,
      confirmPassword: newPassword
    };

    await post(
      "/change-password",
      validBody
    ).expect(401);

    console.log("Unauthorized Password Change Rejection: PASS");

    await post(
      "/change-password",
      {
        ...validBody,
        newPassword: "short",
        confirmPassword: "short"
      },
      deviceOne
    ).expect(400);

    console.log("Weak Password Rejection: PASS");

    await post(
      "/change-password",
      {
        ...validBody,
        confirmPassword: "different-password"
      },
      deviceOne
    ).expect(400);

    console.log("Password Confirmation Protection: PASS");

    await post(
      "/change-password",
      {
        currentPassword: oldPassword,
        newPassword: oldPassword,
        confirmPassword: oldPassword
      },
      deviceOne
    ).expect(400);

    console.log("Same Password Rejection: PASS");

    await post(
      "/change-password",
      {
        ...validBody,
        currentPassword: "incorrect-password"
      },
      deviceOne
    ).expect(401);

    console.log("Incorrect Current Password Rejection: PASS");

    await request(testApp)
      .post(base + "/change-password")
      .set("Origin", "http://localhost:5173")
      .set("Cookie", deviceOne)
      .send(validBody)
      .expect(403);

    console.log("Storefront Origin Protection: PASS");

    const changed = await post(
      "/change-password",
      validBody,
      deviceOne
    ).expect(200);

    assert.equal(
      changed.body.data.requiresLogin,
      true
    );

    assert.equal(
      changed.headers["set-cookie"].length,
      2
    );

    console.log("Password Change API: PASS");
    console.log("Authentication Cookie Clearing: PASS");

    const updated = await Admin.findById(
      adminId
    ).select("+passwordHash");

    assert.equal(
      await verifyPassword(
        newPassword,
        updated.passwordHash
      ),
      true
    );

    assert.equal(
      await verifyPassword(
        oldPassword,
        updated.passwordHash
      ),
      false
    );

    assert.ok(
      updated.passwordChangedAt.getTime() >
      staleAdmin.passwordChangedAt.getTime()
    );

    console.log("New Password Hash Verification: PASS");
    console.log("Old Password Hash Rejection: PASS");
    console.log("Password Change Timestamp: PASS");

    for (const cookies of [deviceOne, deviceTwo]) {
      await request(testApp)
        .get(base + "/profile")
        .set("Origin", origin)
        .set("Cookie", cookies)
        .expect(401);

      await post(
        "/refresh",
        {},
        cookies
      ).expect(401);
    }

    console.log("All Device Access Invalidation: PASS");
    console.log("All Device Refresh Invalidation: PASS");

    const staleSession =
      await createAdminSession(staleAdmin);

    await assert.rejects(
      () => authenticateAdminSession(
        staleSession.accessToken
      ),
      error => error.statusCode === 401
    );

    await post(
      "/refresh",
      {},
      [
        "admin_refresh_token=" +
        staleSession.refreshToken
      ]
    ).expect(401);

    console.log("Stale Credential Session Protection: PASS");

    await post("/login", {
      username,
      password: oldPassword
    }).expect(401);

    console.log("Old Password Login Rejection: PASS");

    const newCookies = await login(newPassword);

    await request(testApp)
      .get(base + "/profile")
      .set("Origin", origin)
      .set("Cookie", newCookies)
      .expect(200);

    console.log("New Password Login: PASS");
    console.log("New Session Authentication: PASS");

    // Two validly formatted password-change attempts
    // have already been consumed.

    for (
      let i = 2;
      i < env.ADMIN_LOGIN_MAX_ATTEMPTS;
      i++
    ) {
      await post(
        "/change-password",
        {
          currentPassword: "incorrect-password",
          newPassword: oldPassword,
          confirmPassword: oldPassword
        },
        newCookies
      ).expect(401);
    }

    const limited = await post(
      "/change-password",
      {
        currentPassword: newPassword,
        newPassword: oldPassword,
        confirmPassword: oldPassword
      },
      newCookies
    ).expect(429);

    assert.ok(
      Number(limited.headers["retry-after"]) > 0
    );

    console.log("Password Change Rate Limiting: PASS");

  } finally {
    try {
      await AdminSession.deleteMany({ adminId });

      await Admin.deleteOne({
        _id: adminId,
        username
      });

      await AdminLoginAttempt.deleteMany({
        key: { $in: attemptKeys }
      });

      assert.equal(
        await AdminSession.countDocuments({ adminId }),
        0
      );

      assert.equal(
        await Admin.countDocuments({ _id: adminId }),
        0
      );

      assert.equal(
        await AdminLoginAttempt.countDocuments({
          key: { $in: attemptKeys }
        }),
        0
      );

      assert.equal(
        await Admin.countDocuments({ role: "owner" }),
        existingOwnerCount
      );

      console.log("Temporary Test Data Cleanup: PASS");
      console.log("Existing Owner Account Preservation: PASS");

    } finally {
      await db.disconnectDatabase();
    }
  }
}

main().catch(async error => {
  console.error("Password Test Failed:", error.name);
  console.error("Error Code:", error.code || "N/A");

  if (error.code === "ERR_ASSERTION") {
    console.error(
      "Assertion Location:",
      error.stack?.split("\n").find(
        line => line.includes("test-admin-password.js")
      )
    );
  }

  await db.disconnectDatabase();

  process.exitCode = 1;
});
