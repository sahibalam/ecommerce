import apiClient, {
  sessionRefresh
} from "../api/apiClient";

const BASE_PATH = "/admin/auth";

let operationQueue = Promise.resolve();

function serializeAuthOperation(operation) {
  const result = operationQueue.then(operation);

  operationQueue = result.catch(() => {});

  return result;
}

function isAuthenticationError(error) {
  return (
    error.response?.status === 401 &&
    [
      "ADMIN_AUTH_REQUIRED",
      "ADMIN_SESSION_INVALID"
    ].includes(error.response?.data?.code)
  );
}

async function runSessionEndingOperation(request) {
  // Obtain a valid access session before pausing refresh.
  await getAdminProfile();

  await sessionRefresh.pauseAndDrain();

  try {
    const response = await request();

    return response.data;
  } catch (error) {
    sessionRefresh.resume();

    if (isAuthenticationError(error)) {
      // Refresh if access expired immediately before the operation.
      await getAdminProfile();

      await sessionRefresh.pauseAndDrain();

      try {
        const response = await request();

        return response.data;
      } catch (retryError) {
        sessionRefresh.resume();
        throw retryError;
      }
    }

    throw error;
  }
}

export function loginAdmin(username, password) {
  return serializeAuthOperation(async () => {
    await sessionRefresh.pauseAndDrain();

    const response = await apiClient.post(
      `${BASE_PATH}/login`,
      { username, password }
    );

    sessionRefresh.resume();

    return response.data;
  });
}

export async function getAdminProfile() {
  const response = await apiClient.get(
    `${BASE_PATH}/profile`
  );

  return response.data;
}

export function refreshAdminSession() {
  return sessionRefresh.refreshOnce();
}

export function logoutAdmin() {
  return serializeAuthOperation(async () => {
    await sessionRefresh.pauseAndDrain();

    try {
      const response = await apiClient.post(
        `${BASE_PATH}/logout`,
        {}
      );

      return response.data;
    } catch (error) {
      sessionRefresh.resume();
      throw error;
    }
  });
}

export function logoutAllAdminSessions() {
  return serializeAuthOperation(() =>
    runSessionEndingOperation(() =>
      apiClient.post(`${BASE_PATH}/logout-all`, {})
    )
  );
}

export function changeAdminPassword({
  currentPassword,
  newPassword,
  confirmPassword
}) {
  return serializeAuthOperation(() =>
    runSessionEndingOperation(() =>
      apiClient.post(`${BASE_PATH}/change-password`, {
        currentPassword,
        newPassword,
        confirmPassword
      })
    )
  );
}
