
const crypto = require("node:crypto");

const CustomerLoginAttempt = require(
  "../models/CustomerLoginAttempt"
);

const getCustomerAuthConfig = require(
  "../config/customerAuth"
);

function createRateLimitKey(type, value) {
  return crypto
    .createHash("sha256")
    .update(`${type}:${String(value).trim().toLowerCase()}`)
    .digest("hex");
}

async function consumeLoginAttempt(key) {
  const config = getCustomerAuthConfig();

  const now = new Date();

  const expiresAt = new Date(
    now.getTime() +
    config.loginWindowSeconds * 1000
  );

  const expired = {
    $lte: [
      { $ifNull: ["$expiresAt", new Date(0)] },
      now
    ]
  };

  const pipeline = [
    {
      $set: {
        attempts: {
          $cond: [
            expired,
            1,
            {
              $min: [
                {
                  $add: [
                    { $ifNull: ["$attempts", 0] },
                    1
                  ]
                },
                config.loginMaxAttempts + 1
              ]
            }
          ]
        },

        expiresAt: {
          $cond: [
            expired,
            expiresAt,
            "$expiresAt"
          ]
        },

        createdAt: {
          $ifNull: ["$createdAt", now]
        },

        updatedAt: now
      }
    }
  ];

  let record;

  try {
    record =
      await CustomerLoginAttempt.collection.findOneAndUpdate(
        { key },
        pipeline,
        {
          upsert: true,
          returnDocument: "after"
        }
      );

  } catch (error) {
    if (error.code !== 11000) {
      throw error;
    }

    record =
      await CustomerLoginAttempt.collection.findOneAndUpdate(
        { key },
        pipeline,
        {
          upsert: true,
          returnDocument: "after"
        }
      );
  }

  if (!record) {
    throw new Error("Login rate limit update failed");
  }

  return {
    allowed:
      record.attempts <= config.loginMaxAttempts,

    attempts: record.attempts,

    remaining: Math.max(
      0,
      config.loginMaxAttempts - record.attempts
    ),

    retryAfter: Math.max(
      1,
      Math.ceil(
        (record.expiresAt.getTime() - Date.now()) / 1000
      )
    )
  };
}

module.exports = {
  createRateLimitKey,
  consumeLoginAttempt
};
