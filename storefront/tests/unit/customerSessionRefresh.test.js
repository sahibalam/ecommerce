import test from "node:test";
import assert from "node:assert/strict";
import axios from "axios";

import {
  createSessionRefresh
} from "../../src/api/customerSessionRefresh.js";

function success(config, data = { success: true }) {
  return {
    status: 200,
    statusText: "OK",
    headers: {},
    config,
    data
  };
}

function failure(config, status, code) {
  const response = {
    status,
    statusText: "Error",
    headers: {},
    config,
    data: {
      success: false,
      code
    }
  };

  return new axios.AxiosError(
    code,
    "ERR_BAD_REQUEST",
    config,
    null,
    response
  );
}

function setup(options = {}) {
  let refreshCalls = 0;
  let requestCalls = 0;
  let expiredEvents = 0;
  let refreshed = false;

  const client = axios.create({
    adapter: async config => {
      requestCalls += 1;

      if (options.requestHandler) {
        return options.requestHandler(
          config,
          refreshed
        );
      }

      if (!refreshed || options.alwaysFail) {
        throw failure(
          config,
          401,
          options.errorCode || "CUSTOMER_SESSION_INVALID"
        );
      }

      return success(config);
    }
  });

  const refreshClient = axios.create({
    adapter: async config => {
      refreshCalls += 1;

      if (options.refreshGate) {
        await options.refreshGate;
      }

      if (options.refreshStatus) {
        throw failure(
          config,
          options.refreshStatus,
          "REFRESH_FAILED"
        );
      }

      refreshed = true;

      return success(config);
    }
  });

  const manager = createSessionRefresh(
    client,
    refreshClient
  );

  manager.subscribe(() => {
    expiredEvents += 1;
  });

  return {
    client,
    manager,

    counts() {
      return {
        refreshCalls,
        requestCalls,
        expiredEvents
      };
    }
  };
}

test("Expired access token refreshes and retries", async () => {
  const { client, counts } = setup();

  const response = await client.get("/customer/auth/profile");

  assert.equal(response.status, 200);

  assert.deepEqual(counts(), {
    refreshCalls: 1,
    requestCalls: 2,
    expiredEvents: 0
  });
});

test("Ten concurrent requests share one refresh", async () => {
  const { client, counts } = setup();

  const responses = await Promise.all(
    Array.from(
      { length: 10 },
      () => client.get("/customer/auth/profile")
    )
  );

  assert.ok(responses.every(r => r.status === 200));
  assert.equal(counts().refreshCalls, 1);
  assert.equal(counts().requestCalls, 20);
});

test("Missing access token triggers refresh", async () => {
  const { client, counts } = setup({
    errorCode: "CUSTOMER_AUTH_REQUIRED"
  });

  await client.get("/customer/auth/profile");

  assert.equal(counts().refreshCalls, 1);
});

test("Incorrect login does not trigger refresh", async () => {
  const { client, counts } = setup({
    errorCode: "INVALID_CUSTOMER_CREDENTIALS"
  });

  await assert.rejects(
    client.post("/customer/auth/login", {})
  );

  assert.equal(counts().refreshCalls, 0);
});

test("Incorrect current password does not refresh", async () => {
  const { client, counts } = setup({
    errorCode: "INCORRECT_CURRENT_PASSWORD"
  });

  await assert.rejects(
    client.post("/customer/auth/change-password", {})
  );

  assert.equal(counts().refreshCalls, 0);
});

test("Refresh endpoint cannot recursively refresh", async () => {
  const { client, counts } = setup();

  await assert.rejects(
    client.post("/customer/auth/refresh", {})
  );

  assert.equal(counts().refreshCalls, 0);
});

test("Logout endpoint does not trigger refresh", async () => {
  const { client, counts } = setup();

  await assert.rejects(
    client.post("/customer/auth/logout", {})
  );

  assert.equal(counts().refreshCalls, 0);
});

test("Invalid refresh session emits expiry event", async () => {
  const { client, counts } = setup({
    refreshStatus: 401
  });

  await assert.rejects(
    client.get("/customer/auth/profile")
  );

  assert.equal(counts().refreshCalls, 1);
  assert.equal(counts().expiredEvents, 1);
});

test("Temporary refresh failure preserves session", async () => {
  const { client, counts } = setup({
    refreshStatus: 503
  });

  await assert.rejects(
    client.get("/customer/auth/profile")
  );

  assert.equal(counts().refreshCalls, 1);
  assert.equal(counts().expiredEvents, 0);
});

test("Original request retries only once", async () => {
  const { client, counts } = setup({
    alwaysFail: true
  });

  await assert.rejects(
    client.get("/customer/auth/profile")
  );

  assert.equal(counts().refreshCalls, 1);
  assert.equal(counts().requestCalls, 2);
});

test("Paused session cannot start a refresh", async () => {
  const { client, manager, counts } = setup();

  await manager.pauseAndDrain();

  await assert.rejects(
    client.get("/customer/auth/profile")
  );

  assert.equal(counts().refreshCalls, 0);
});

test("Logout drains refresh and blocks stale retry", async () => {
  let release;

  const gate = new Promise(resolve => {
    release = resolve;
  });

  const { manager, client, counts } = setup({
    refreshGate: gate
  });

  const pending = client
    .get("/customer/auth/profile")
    .then(
      () => false,
      () => true
    );

  while (counts().refreshCalls === 0) {
    await new Promise(resolve => setTimeout(resolve, 1));
  }

  const draining = manager.pauseAndDrain();

  release();

  await draining;

  assert.equal(await pending, true);
  assert.equal(counts().requestCalls, 1);
  assert.equal(counts().expiredEvents, 0);
});

test("New login can resume refresh management", async () => {
  const { client, manager, counts } = setup();

  await manager.pauseAndDrain();

  manager.resume();

  await client.get("/customer/auth/profile");

  assert.equal(counts().refreshCalls, 1);
});

test("Non-admin requests are not refreshed", async () => {
  const { client, counts } = setup();

  await assert.rejects(
    client.get("/health")
  );

  assert.equal(counts().refreshCalls, 0);
});

test("Rate-limit response does not trigger refresh", async () => {
  const { client, counts } = setup({
    requestHandler(config) {
      throw failure(
        config,
        429,
        "CUSTOMER_LOGIN_RATE_LIMITED"
      );
    }
  });

  await assert.rejects(
    client.get("/customer/auth/profile")
  );

  assert.equal(counts().refreshCalls, 0);
});
