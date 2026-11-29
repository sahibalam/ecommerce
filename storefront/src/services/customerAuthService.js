import client, {
  customerSessionRefresh as session
} from "../api/customerApiClient";

const BASE = "/customer/auth";

let queue = Promise.resolve();

function serialize(operation) {
  const result = queue.then(operation);
  queue = result.catch(() => {});
  return result;
}

function unwrapCustomer(response) {
  const customer = response.data?.data?.customer;

  if (
    response.data?.success !== true ||
    !customer ||
    typeof customer.id !== "string" ||
    typeof customer.username !== "string" ||
    customer.role !== "customer"
  ) {
    throw new Error("Invalid customer response");
  }

  return customer;
}

export async function getCustomerProfile() {
  return unwrapCustomer(
    await client.get(`${BASE}/profile`)
  );
}

function startSession(path, payload) {
  return serialize(async () => {
    await session.pauseAndDrain();

    try {
      const customer = unwrapCustomer(
        await client.post(`${BASE}/${path}`, payload)
      );

      session.resume();
      return customer;
    } catch (error) {
      session.resume();
      throw error;
    }
  });
}

export function loginCustomer(username, password) {
  return startSession("login", {
    username,
    password
  });
}

export function registerCustomer(payload) {
  return startSession("register", payload);
}

function isSessionError(error) {
  return error.response?.status === 401 &&
    [
      "CUSTOMER_AUTH_REQUIRED",
      "CUSTOMER_SESSION_INVALID"
    ].includes(error.response?.data?.code);
}

function endSession(path, payload = {}, protectedRoute = true) {
  return serialize(async () => {
    if (protectedRoute) {
      await getCustomerProfile();
    }

    await session.pauseAndDrain();

    try {
      const response = await client.post(
        `${BASE}/${path}`, payload
      );

      return response.data;
    } catch (error) {
      session.resume();

      if (!protectedRoute || !isSessionError(error)) {
        throw error;
      }

      await getCustomerProfile();
      await session.pauseAndDrain();

      try {
        const response = await client.post(
          `${BASE}/${path}`, payload
        );

        return response.data;
      } catch (retryError) {
        session.resume();
        throw retryError;
      }
    }
  });
}

export function logoutCustomer() {
  return endSession("logout", {}, false);
}

export function logoutAllCustomerSessions() {
  return endSession("logout-all");
}

export function changeCustomerPassword(passwords) {
  return endSession("change-password", passwords);
}

export function updateCustomerProfile(payload) {
  return serialize(async () => {
    return unwrapCustomer(
      await client.patch("/customer/profile", payload)
    );
  });
}
