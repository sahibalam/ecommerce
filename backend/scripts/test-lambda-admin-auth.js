
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const mongoose = require("mongoose");

const env = require("../src/config/env");
const db = require("../src/config/database");

const { handler } = require("../src/handler");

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
  "lambda_test_" +
  crypto.randomBytes(8).toString("hex");

const password =
  crypto.randomBytes(24).toString("hex");

const origin = "http://localhost:5174";

const base = `/api/${env.API_VERSION}/admin/auth`;

const sourceIp =
  "2001:db8:" +
  Array.from(
    { length: 6 },
    () => crypto.randomBytes(2).toString("hex")
  ).join(":");

const ipKey = createRateLimitKey(
  "ip",
  sourceIp
);

const usernameKey = createRateLimitKey(
  "username",
  username
);

async function invoke({
  method = "GET",
  path,
  body,
  cookies,
  requestOrigin = origin
}) {
  const requestId = crypto.randomUUID();

  const event = {
    version: "2.0",

    routeKey: "$default",

    rawPath: path,

    rawQueryString: "",

    headers: {
      host: "example.execute-api.us-east-1.amazonaws.com",
      origin: requestOrigin,
      "content-type": "application/json",
      "user-agent": "Lambda-Authentication-Test"
    },

    requestContext: {
      accountId: "000000000000",
      apiId: "local-test",
      domainName: "example.execute-api.us-east-1.amazonaws.com",
      domainPrefix: "example",
      requestId,
      routeKey: "$default",
      stage: "$default",
      timeEpoch: Date.now(),

      http: {
        method,
        path,
        protocol: "HTTP/1.1",
        sourceIp,
        userAgent: "Lambda-Authentication-Test"
      }
    },

    isBase64Encoded: false
  };

  if (body !== undefined) {
    event.body = JSON.stringify(body);
  }

  if (cookies) {
    event.cookies = cookies;
  }

  const response = await handler(event, {
    awsRequestId: requestId,
    functionName: "beauty-ecommerce-test",
    callbackWaitsForEmptyEventLoop: false,
    getRemainingTimeInMillis: () => 30000
  });

  return {
    ...response,

    parsedBody: response.body
      ? JSON.parse(response.body)
      : null
  };
}

function extractCookies(response) {
  assert.ok(
    Array.isArray(response.cookies),
    "API Gateway v2 cookies array missing"
  );

  assert.equal(
    response.cookies.length,
    2
  );

  for (const cookie of response.cookies) {
    assert.ok(cookie.includes("HttpOnly"));
    assert.ok(cookie.includes("SameSite=Lax"));
  }

  return response.cookies.map(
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

  const ownerCount =
    await Admin.countDocuments({
      role: "owner"
    });

  try {
    await Admin.create({
      _id: adminId,
      username,
      email: username + "@example.test",
      fullName: "Temporary Lambda Test Admin",
      passwordHash: await hashPassword(password),
      passwordChangedAt: new Date(),
      role: "owner",
      isActive: true
    });

    const unauthorized = await invoke({
      path: base + "/profile"
    });

    assert.equal(
      unauthorized.statusCode,
      401
    );

    console.log("Lambda Unauthorized Access Rejection: PASS");

    const login = await invoke({
      method: "POST",
      path: base + "/login",
      body: { username, password }
    });

    assert.equal(
      login.statusCode,
      200,
      "Lambda login failed"
    );

    assert.equal(
      login.parsedBody.data.admin.id,
      String(adminId)
    );

    console.log("Lambda Admin Login: PASS");

    const cookies = extractCookies(login);

    console.log("API Gateway v2 Cookie Serialization: PASS");
    console.log("HTTP-only Cookie Protection: PASS");

    const ipAttempt =
      await AdminLoginAttempt.findOne({
        key: ipKey
      }).lean();

    assert.ok(
      ipAttempt,
      "API Gateway source IP was not used"
    );

    assert.equal(
      ipAttempt.attempts,
      1
    );

    console.log("API Gateway Client IP Extraction: PASS");
    console.log("Persistent Lambda Rate Limit Record: PASS");

    const profile = await invoke({
      path: base + "/profile",
      cookies
    });

    assert.equal(profile.statusCode, 200);

    assert.equal(
      profile.parsedBody.data.admin.username,
      username
    );

    console.log("Lambda Authenticated Profile: PASS");
    console.log("Incoming API Gateway Cookies: PASS");

    const forbidden = await invoke({
      path: base + "/profile",
      cookies,
      requestOrigin: "http://localhost:5173"
    });

    assert.equal(
      forbidden.statusCode,
      403
    );

    console.log("Lambda Storefront Origin Rejection: PASS");

    const refreshed = await invoke({
      method: "POST",
      path: base + "/refresh",
      cookies,
      body: {}
    });

    assert.equal(
      refreshed.statusCode,
      200
    );

    const newCookies =
      extractCookies(refreshed);

    assert.notDeepEqual(
      newCookies,
      cookies
    );

    console.log("Lambda Refresh Token Rotation: PASS");

    const oldRefresh = await invoke({
      method: "POST",
      path: base + "/refresh",
      cookies,
      body: {}
    });

    assert.equal(
      oldRefresh.statusCode,
      401
    );

    console.log("Lambda Old Refresh Token Rejection: PASS");

    const warmProfile = await invoke({
      path: base + "/profile",
      cookies: newCookies
    });

    assert.equal(
      warmProfile.statusCode,
      200
    );

    assert.equal(
      await db.connectDatabase(),
      connection
    );

    console.log("Simulated Warm Invocation: PASS");
    console.log("Database Connection Reuse: PASS");

    const logout = await invoke({
      method: "POST",
      path: base + "/logout",
      cookies: newCookies,
      body: {}
    });

    assert.equal(
      logout.statusCode,
      200
    );

    assert.ok(
      Array.isArray(logout.cookies)
    );

    assert.equal(
      logout.cookies.length,
      2
    );

    for (const cookie of logout.cookies) {
      assert.match(
        cookie,
        /Expires=Thu, 01 Jan 1970/i
      );
    }

    console.log("Lambda Logout: PASS");
    console.log("Lambda Cookie Clearing: PASS");

    const revoked = await invoke({
      path: base + "/profile",
      cookies: newCookies
    });

    assert.equal(
      revoked.statusCode,
      401
    );

    console.log("Lambda Revoked Session Rejection: PASS");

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
        key: {
          $in: [ipKey, usernameKey]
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
            $in: [ipKey, usernameKey]
          }
        }),
        0
      );

      assert.equal(
        await Admin.countDocuments({
          role: "owner"
        }),
        ownerCount
      );

      console.log("Temporary Lambda Test Data Cleanup: PASS");
      console.log("Existing Owner Account Preservation: PASS");

    } finally {
      await db.disconnectDatabase();
    }
  }
}

main().catch(async error => {
  console.error(
    "Lambda Authentication Test Failed:",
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
        line => line.includes("test-lambda-admin-auth.js")
      )
    );

    if (
      typeof error.actual === "number" &&
      typeof error.expected === "number"
    ) {
      console.error("Expected:", error.expected);
      console.error("Actual:", error.actual);
    }
  }

  await db.disconnectDatabase();

  process.exitCode = 1;
});
