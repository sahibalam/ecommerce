
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const mongoose = require("mongoose");

const env = require("../src/config/env");
const db = require("../src/config/database");

const Admin = require("../src/models/Admin");
const AdminSession = require("../src/models/AdminSession");
const AdminLoginAttempt = require("../src/models/AdminLoginAttempt");

const {
  hashPassword,
  verifyPassword
} = require("../src/utils/adminPassword");

const {
  changeAdminPassword
} = require("../src/services/adminPasswordService");

const {
  createAdminSession,
  authenticateAdminSession,
  rotateAdminSession
} = require("../src/services/adminSessionService");

const {
  createRateLimitKey
} = require("../src/services/adminLoginRateLimit");

const adminId = new mongoose.Types.ObjectId();

const username =
  "concurrency_test_" +
  crypto.randomBytes(8).toString("hex");

function randomPassword() {
  return crypto.randomBytes(24).toString("hex");
}

const oldPassword = randomPassword();
const passwordA = randomPassword();
const passwordB = randomPassword();
const passwordC = randomPassword();

const attemptKey = createRateLimitKey(
  "password-change",
  String(adminId)
);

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

  const ownerCount = await Admin.countDocuments({
    role: "owner"
  });

  try {
    const admin = await Admin.create({
      _id: adminId,
      username,
      email: username + "@example.test",
      fullName: "Temporary Concurrency Test",
      passwordHash: await hashPassword(oldPassword),
      passwordChangedAt: new Date(),
      role: "owner",
      isActive: true
    });

    const oldSession = await createAdminSession(admin);

    console.log("Initial Admin Session: PASS");

    // Submit two simultaneous password changes.

    const results = await Promise.allSettled([
      changeAdminPassword({
        adminId: String(adminId),
        currentPassword: oldPassword,
        newPassword: passwordA,
        confirmPassword: passwordA
      }),

      changeAdminPassword({
        adminId: String(adminId),
        currentPassword: oldPassword,
        newPassword: passwordB,
        confirmPassword: passwordB
      })
    ]);

    const successful = results.filter(
      result => result.status === "fulfilled"
    );

    const rejected = results.filter(
      result => result.status === "rejected"
    );

    assert.equal(successful.length, 1);
    assert.equal(rejected.length, 1);

    console.log(
      "Concurrent Password Change Single Winner: PASS"
    );

    assert.ok(
      [401, 409].includes(
        rejected[0].reason.statusCode
      )
    );

    console.log(
      "Concurrent Password Change Rejection: PASS"
    );

    const winningPassword =
      results[0].status === "fulfilled"
        ? passwordA
        : passwordB;

    const losingPassword =
      results[0].status === "fulfilled"
        ? passwordB
        : passwordA;

    const updatedAdmin = await Admin.findById(
      adminId
    ).select("+passwordHash");

    assert.equal(
      await verifyPassword(
        winningPassword,
        updatedAdmin.passwordHash
      ),
      true
    );

    assert.equal(
      await verifyPassword(
        losingPassword,
        updatedAdmin.passwordHash
      ),
      false
    );

    assert.equal(
      await verifyPassword(
        oldPassword,
        updatedAdmin.passwordHash
      ),
      false
    );

    console.log("Winning Password Verification: PASS");
    console.log("Losing Password Rejection: PASS");
    console.log("Original Password Rejection: PASS");

    await assert.rejects(
      () => authenticateAdminSession(
        oldSession.accessToken
      ),
      error => error.statusCode === 401
    );

    await assert.rejects(
      () => rotateAdminSession(
        oldSession.refreshToken
      ),
      error => error.statusCode === 401
    );

    console.log("Original Access Token Rejection: PASS");
    console.log("Original Refresh Token Rejection: PASS");

    const currentSession =
      await createAdminSession(updatedAdmin);

    await authenticateAdminSession(
      currentSession.accessToken
    );

    console.log("New Credential Session: PASS");

    // Perform another valid password change.

    const nextChange = await changeAdminPassword({
      adminId: String(adminId),
      currentPassword: winningPassword,
      newPassword: passwordC,
      confirmPassword: passwordC
    });

    assert.equal(nextChange.requiresLogin, true);

    assert.ok(
      nextChange.passwordChangedAt.getTime() >
      updatedAdmin.passwordChangedAt.getTime()
    );

    console.log("Monotonic Credential Timestamp: PASS");

    const latestAdmin = await Admin.findById(adminId);

    const latestSession =
      await createAdminSession(latestAdmin);

    // Simulate delayed cleanup from the earlier
    // password change using the corrected filter.

    await AdminSession.updateMany(
      {
        adminId,
        revokedAt: null,

        $or: [
          {
            credentialChangedAt: {
              $lt: updatedAdmin.passwordChangedAt
            }
          },
          {
            credentialChangedAt: null
          }
        ]
      },
      {
        $set: {
          revokedAt: new Date()
        }
      }
    );

    const authentication =
      await authenticateAdminSession(
        latestSession.accessToken
      );

    assert.equal(
      authentication.admin.id,
      String(adminId)
    );

    console.log(
      "Delayed Cleanup Newer Session Protection: PASS"
    );

    await assert.rejects(
      () => authenticateAdminSession(
        currentSession.accessToken
      ),
      error => error.statusCode === 401
    );

    console.log(
      "Previous Credential Session Invalidation: PASS"
    );

    const refreshed = await rotateAdminSession(
      latestSession.refreshToken
    );

    assert.equal(
      refreshed.sessionId,
      latestSession.sessionId
    );

    console.log("Latest Session Refresh: PASS");

  } finally {
    try {
      await AdminSession.deleteMany({
        adminId
      });

      await Admin.deleteOne({
        _id: adminId,
        username
      });

      await AdminLoginAttempt.deleteMany({
        key: attemptKey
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
          key: attemptKey
        }),
        0
      );

      assert.equal(
        await Admin.countDocuments({
          role: "owner"
        }),
        ownerCount
      );

      console.log("Temporary Test Data Cleanup: PASS");
      console.log("Existing Owner Account Preservation: PASS");

    } finally {
      await db.disconnectDatabase();
    }
  }
}

main().catch(async error => {
  console.error(
    "Concurrency Test Failed:",
    error.name
  );

  console.error(
    "Error Code:",
    error.code || "N/A"
  );

  if (error.code === "ERR_ASSERTION") {
    console.error(
      "Assertion Location:",
      error.stack?.split("\n").find(
        line => line.includes(
          "test-admin-password-concurrency.js"
        )
      )
    );
  }

  await db.disconnectDatabase();

  process.exitCode = 1;
});
