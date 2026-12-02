import apiClient from "../api/apiClient";

const endpoint = "/admin/integrations/botclap";

function unwrap(response, field) {
  const result = response.data?.data?.[field];

  if (response.data?.success !== true || !result) {
    throw new Error("Invalid integration response");
  }

  return result;
}

function settings(response) {
  const data = unwrap(response, "settings");

  if (
    typeof data.enabled !== "boolean" ||
    typeof data.storefrontChatEnabled !== "boolean" ||
    typeof data.credentialConfigured !== "boolean" ||
    !Number.isSafeInteger(data.revision) ||
    data.revision < 0
  ) {
    throw new Error("Invalid settings response");
  }

  return data;
}

export async function getBotclapSettings(signal) {
  return settings(await apiClient.get(endpoint, { signal }));
}

export async function saveBotclapSettings(payload) {
  return settings(await apiClient.patch(endpoint, payload));
}

export async function saveBotclapTrackingPermission(payload) {
  const result = settings(
    await apiClient.patch(
      endpoint + "/order-tracking",
      payload
    )
  );

  const permission = result.orderTrackingAuthorization;

  if (
    typeof permission?.enabled !== "boolean" ||
    !Number.isSafeInteger(permission.revision) ||
    permission.revision < 0
  ) {
    throw new Error("Invalid tracking permission response");
  }

  return result;
}

export async function testBotclapConnection(payload) {
  const result = unwrap(
    await apiClient.post(endpoint + "/test-connection", payload),
    "connection"
  );

  if (typeof result.connected !== "boolean") {
    throw new Error("Invalid connection response");
  }

  return result;
}
