"use strict";

const {
  isValidApiKey
} = require("./botclapCredentialService");

const BASE_URL =
  "https://botclap.com/api/integrations/v1";

function normalizeWhatsAppNumber(value) {
  if (typeof value !== "string") return "";

  const number = value
    .trim()
    .replace(/[\s()-]/g, "")
    .replace(/^\+/, "");

  return (
    number.length >= 8 &&
    number.length <= 15 &&
    /^[1-9][0-9]+$/.test(number)
  ) ? number : "";
}

async function testBotClapConnection(
  apiKey,
  { fetchImpl = globalThis.fetch } = {}
) {
  if (!isValidApiKey(apiKey)) {
    return {
      connected: false,
      code: "INVALID_API_KEY"
    };
  }

  try {
    const response = await fetchImpl(
      BASE_URL + "/connection",
      {
        method: "GET",
        redirect: "error",
        cache: "no-store",
        signal: AbortSignal.timeout(8000),

        headers: {
          Accept: "application/json",
          Authorization: "Bearer " + apiKey
        }
      }
    );

    if (response.status === 401) {
      return {
        connected: false,
        code: "INVALID_API_KEY"
      };
    }

    if (response.status === 403) {
      return {
        connected: false,
        code: "ACCESS_DENIED"
      };
    }

    if (response.status === 429) {
      return {
        connected: false,
        code: "RATE_LIMITED"
      };
    }

    if (!response.ok) {
      return {
        connected: false,
        code: "BOTCLAP_UNAVAILABLE"
      };
    }

    const contentType =
      response.headers.get("content-type") || "";

    if (!contentType.includes("application/json")) {
      return {
        connected: false,
        code: "INVALID_RESPONSE"
      };
    }

    const reader = response.body.getReader();
    const chunks = [];
    let size = 0;

    try {
      while (true) {
        const { done, value } = await reader.read();

        if (done) break;

        size += value.byteLength;

        if (size > 32768) {
          await reader.cancel();

          return {
            connected: false,
            code: "INVALID_RESPONSE"
          };
        }

        chunks.push(Buffer.from(value));
      }
    } finally {
      reader.releaseLock();
    }

    const data = JSON.parse(
      Buffer.concat(chunks).toString("utf8")
    );

    const number = normalizeWhatsAppNumber(
      data?.business?.whatsappNumber
    );

    if (
      data?.success !== true ||
      data.connected !== true ||
      data.apiVersion !== "v1" ||
      data.application?.type !== "ecommerce" ||
      !Array.isArray(data.permissions) ||
      !data.permissions.includes("connection:read") ||
      typeof data.business?.name !== "string" ||
      !data.business.name.trim() ||
      !number
    ) {
      return {
        connected: false,
        code: "INVALID_RESPONSE"
      };
    }

    const identity = data.identity;

    const validIdentity = Boolean(
      identity &&
      typeof identity.integrationId === "string" &&
      /^[a-f0-9]{24}$/.test(identity.integrationId) &&
      typeof identity.clientId === "string" &&
      /^[a-f0-9]{24}$/.test(identity.clientId) &&
      typeof identity.wabaId === "string" &&
      /^[0-9]{5,30}$/.test(identity.wabaId)
    );

    return {
      connected: true,
      ...(validIdentity ? {
        identity: Object.freeze({
          integrationId: identity.integrationId,
          clientId: identity.clientId,
          wabaId: identity.wabaId
        })
      } : {}),
      ...(validIdentity && data.permissions.includes("messages:send")
        ? { trackingAllowed: true } : {}),
      businessName: data.business.name.trim().slice(0, 200),
      whatsappNumber: number,
      ...(data.permissions.includes("contacts:write")
        ? { contactsWriteAllowed: true }
        : {})
    };

  } catch {
    return {
      connected: false,
      code: "BOTCLAP_UNAVAILABLE"
    };
  }
}

module.exports = {
  BASE_URL,
  normalizeWhatsAppNumber,
  testBotClapConnection
};
