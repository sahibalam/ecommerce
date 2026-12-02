"use strict";

const crypto = require("node:crypto");
const mongoose = require("mongoose");

const COLLECTION = "botclap_tracking_rate_limits";
const WINDOW_MS = 60000;
const RETENTION_MS = 600000;
const INTEGRATION_LIMIT = 120;
const CUSTOMER_LIMIT = 10;

function counterKey(scope, identity, windowStart) {
  return crypto.createHash("sha256")
    .update(JSON.stringify([
      "botclap-tracking-rate-limit-v1",
      scope,
      identity,
      windowStart
    ]))
    .digest("hex");
}

function validInput(input) {
  return Boolean(
    input &&
    /^[a-f0-9]{24}$/.test(input.integrationId || "") &&
    /^[a-f0-9]{24}$/.test(input.clientId || "") &&
    /^[0-9]{5,30}$/.test(input.wabaId || "") &&
    /^91[6-9][0-9]{9}$/.test(input.phoneNumber || "")
  );
}

function createDistributedRateLimiter({
  getCollection = () => {
    if (
      mongoose.connection.readyState !== 1 ||
      !mongoose.connection.db
    ) throw Error("DATABASE_UNAVAILABLE");

    return mongoose.connection.db.collection(COLLECTION);
  },
  clock = Date.now
} = {}) {

  async function consume(
    collection,
    scope,
    identity,
    windowStart,
    limit
  ) {
    const id = counterKey(scope, identity, windowStart);

    const expiresAt = new Date(
      windowStart + WINDOW_MS + RETENTION_MS
    );

    const update = {
      $inc: { count: 1 },
      $setOnInsert: {
        expiresAt,
        scope
      }
    };

    const options = {
      upsert: true,
      returnDocument: "after",
      includeResultMetadata: false,
      projection: { count: 1 },
      maxTimeMS: 3000,
      writeConcern: {
        w: "majority",
        wtimeoutMS: 3000
      }
    };

    let result;

    try {
      result = await collection.findOneAndUpdate(
        { _id: id },
        update,
        options
      );
    } catch (error) {
      if (error?.code !== 11000) throw error;

      result = await collection.findOneAndUpdate(
        { _id: id },
        update,
        { ...options, upsert: false }
      );
    }

    if (
      !result ||
      !Number.isSafeInteger(result.count) ||
      result.count < 1
    ) throw Error("INVALID_RATE_LIMIT_COUNTER");

    return result.count <= limit;
  }

  return async function check(input) {
    try {
      if (!validInput(input)) {
        return { allowed: false, unavailable: true };
      }

      const now = clock();

      if (!Number.isSafeInteger(now) || now <= 0) {
        return { allowed: false, unavailable: true };
      }

      const windowStart =
        Math.floor(now / WINDOW_MS) * WINDOW_MS;

      const retryAfter = Math.max(
        1,
        Math.ceil(
          (windowStart + WINDOW_MS - now) / 1000
        )
      );

      const collection = getCollection();

      const tenant = [
        input.integrationId,
        input.clientId,
        input.wabaId
      ];

      const integrationAllowed = await consume(
        collection,
        "integration",
        tenant,
        windowStart,
        INTEGRATION_LIMIT
      );

      if (!integrationAllowed) {
        return {
          allowed: false,
          unavailable: false,
          retryAfter
        };
      }

      const customerAllowed = await consume(
        collection,
        "customer",
        [...tenant, input.phoneNumber],
        windowStart,
        CUSTOMER_LIMIT
      );

      return {
        allowed: customerAllowed,
        unavailable: false,
        retryAfter: customerAllowed ? 0 : retryAfter
      };

    } catch {
      return { allowed: false, unavailable: true };
    }
  };
}

module.exports = {
  COLLECTION,
  WINDOW_MS,
  RETENTION_MS,
  INTEGRATION_LIMIT,
  CUSTOMER_LIMIT,
  counterKey,
  createDistributedRateLimiter
};
