const REFRESHABLE_CODES = new Set([
  "CUSTOMER_AUTH_REQUIRED",
  "CUSTOMER_SESSION_INVALID"
]);

const EXCLUDED_PATHS = new Set([
  "/customer/auth/register",
  "/customer/auth/login",
  "/customer/auth/refresh",
  "/customer/auth/logout"
]);

export function createSessionRefresh(client, refreshClient) {
  let refreshPromise = null;
  let generation = 0;
  let sessionEpoch = 0;
  let paused = false;

  const listeners = new Set();

  function subscribe(listener) {
    listeners.add(listener);

    return () => listeners.delete(listener);
  }

  function notifyExpired() {
    sessionEpoch += 1;
    paused = true;

    for (const listener of listeners) {
      listener();
    }
  }

  function refreshOnce() {
    if (paused) {
      return Promise.reject(
        new Error("Session refresh is paused")
      );
    }

    if (!refreshPromise) {
      const epoch = sessionEpoch;

      refreshPromise = refreshClient
        .post("/customer/auth/refresh", {})
        .then(response => {
          if (epoch !== sessionEpoch || paused) {
            throw new Error("Session changed during refresh");
          }

          generation += 1;

          return response.data;
        })
        .catch(error => {
          if (
            epoch === sessionEpoch &&
            !paused &&
            error.response?.status === 401
          ) {
            notifyExpired();
          }

          throw error;
        })
        .finally(() => {
          refreshPromise = null;
        });
    }

    return refreshPromise;
  }

  async function pauseAndDrain() {
    paused = true;
    sessionEpoch += 1;

    if (refreshPromise) {
      try {
        await refreshPromise;
      } catch {
        // Wait for the outstanding request to settle.
      }
    }
  }

  function resume() {
    paused = false;
    sessionEpoch += 1;
    generation += 1;
  }

  client.interceptors.request.use(config => {
    config._sessionGeneration = generation;
    config._sessionEpoch = sessionEpoch;

    return config;
  });

  client.interceptors.response.use(
    response => response,

    async error => {
      const config = error.config;

      if (
        !config ||
        paused ||
        config._sessionEpoch !== sessionEpoch ||
        error.response?.status !== 401 ||
        !REFRESHABLE_CODES.has(error.response?.data?.code)
      ) {
        throw error;
      }

      const requestPath = String(config.url || "")
        .split("?")[0];

      if (
        !requestPath.startsWith("/customer/") ||
        EXCLUDED_PATHS.has(requestPath)
      ) {
        throw error;
      }

      if (config._sessionRetried) {
        notifyExpired();
        throw error;
      }

      config._sessionRetried = true;

      const epoch = sessionEpoch;

      if (config._sessionGeneration === generation) {
        await refreshOnce();
      }

      if (paused || epoch !== sessionEpoch) {
        throw error;
      }

      return client.request(config);
    }
  );

  return {
    subscribe,
    refreshOnce,
    pauseAndDrain,
    resume
  };
}
