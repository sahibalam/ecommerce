import apiClient from "../api/apiClient";

function unwrap(response) {
  const settings = response.data?.data?.settings;

  if (
    response.data?.success !== true ||
    !settings ||
    typeof settings.enabled !== "boolean" ||
    typeof settings.freeShippingEnabled !== "boolean" ||
    !Number.isSafeInteger(settings.standardCharge) ||
    settings.standardCharge < 0 ||
    !Number.isSafeInteger(settings.freeShippingThreshold) ||
    settings.freeShippingThreshold < 1 ||
    !Number.isSafeInteger(settings.revision) ||
    settings.revision < 0 ||
    settings.currency !== "INR" ||
    settings.country !== "India"
  ) {
    throw new Error("Invalid shipping settings response");
  }

  return settings;
}

export async function getShippingSettings(signal) {
  return unwrap(await apiClient.get(
    "/admin/shipping",
    { signal }
  ));
}

export async function updateShippingSettings(values) {
  return unwrap(await apiClient.patch(
    "/admin/shipping",
    values
  ));
}
