"use strict";

const Settings = require("../models/BotClapIntegration");

const {
  buildTransportPayload
} = require("./botclapEventTransportIdentity");

const {
  decryptApiKey
} = require("./botclapCredentialService");

const {
  dispatchAllowed,
  classifyHttpStatus
} = require("./botclapEventPolicy");

const EVENT_URL =
  "https://botclap.com/api/integrations/v1/events";

async function readSettings() {
  return Settings.findById("store")
    .select("+credential")
    .lean();
}

async function readLimitedJson(response) {
  if (!response.body) {
    throw new Error("Missing response");
  }

  const reader = response.body.getReader();

  const chunks = [];
  let length = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();

      if (done) break;

      length += value.byteLength;

      if (length > 16384) {
        throw new Error("Response too large");
      }

      chunks.push(Buffer.from(value));
    }

    return JSON.parse(
      Buffer.concat(chunks).toString("utf8")
    );

  } finally {
    await reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}

function createDispatcher({
  loadSettings = readSettings,
  decrypt = decryptApiKey,
  fetchImpl = globalThis.fetch,
  env = process.env,
  registerTransportAlias = async (scope, event) => {
    const {
      createIndexedEventLookup
    } = require("./botclapIndexedEventLookup");

    return createIndexedEventLookup({
      AliasModel: require("../models/BotClapEventTransportAlias"),
      OutboxModel: require("../models/BotClapEventOutbox"),
      env
    }).register(scope, event);
  },
  isEnabled = () =>
    process.env.BOTCLAP_EVENT_DISPATCH_ENABLED === "true"
} = {}) {

  async function dispatch(event) {
    if (!isEnabled()) {
      return {
        accepted: false,
        retryable: false,
        code: "DISPATCH_DISABLED"
      };
    }

    let settings;

    try {
      settings = await loadSettings();
    } catch {
      return {
        accepted: false,
        retryable: true,
        code: "SETTINGS_UNAVAILABLE"
      };
    }

    if (!dispatchAllowed(settings, event)) {
      return {
        accepted: false,
        cancelled: true,
        retryable: false,
        code: "INTEGRATION_CHANGED_OR_DISABLED"
      };
    }

    let apiKey;

    try {
      apiKey = decrypt(settings.credential);

      if (
        typeof apiKey !== "string" ||
        apiKey.length !== 97 ||
        !/^bc_live_[a-f0-9]{24}\.[a-f0-9]{64}$/.test(apiKey)
      ) {
        throw new Error("Invalid credential");
      }

    } catch {
      return {
        accepted: false,
        retryable: false,
        code: "CREDENTIAL_UNAVAILABLE"
      };
    }

    let payload;

    try {
      payload = buildTransportPayload(
        event,
        settings,
        apiKey,
        env
      );
    } catch {
      return {
        accepted: false,
        retryable: true,
        code: "EVENT_TRANSPORT_NOT_AUTHORIZED"
      };
    }

    if (payload.version === 2) {
      try {
        const {
          getScope
        } = require("./botclapEventTransportIdentity");

        const aliasId = await registerTransportAlias(
          getScope(env),
          event
        );

        if (aliasId !== payload.eventId) {
          throw Error("TRANSPORT_ALIAS_MISMATCH");
        }

        const latest = await loadSettings();

        if (
          !isEnabled() ||
          !dispatchAllowed(latest, event) ||
          decrypt(latest.credential) !== apiKey ||
          JSON.stringify(
            buildTransportPayload(event, latest, apiKey, env)
          ) !== JSON.stringify(payload)
        ) {
          throw Error("TRANSPORT_AUTHORIZATION_CHANGED");
        }

      } catch {
        return {
          accepted: false,
          retryable: true,
          code: "TRANSPORT_ALIAS_UNAVAILABLE"
        };
      }
    }

    try {
      const response = await fetchImpl(
        EVENT_URL,
        {
          method: "POST",
          redirect: "error",
          signal: AbortSignal.timeout(8000),

          headers: {
            Authorization: "Bearer " + apiKey,
            "Content-Type": "application/json",
            Accept: "application/json",
            "Idempotency-Key": payload.eventId
          },

          body: JSON.stringify(payload)
        }
      );

      if (!response.ok) {
        await response.body?.cancel().catch(() => {});

        return {
          accepted: false,
          ...classifyHttpStatus(response.status)
        };
      }

      const result = await readLimitedJson(response);

      if (
        result.success !== true ||
        result.accepted !== true ||
        result.eventId !== payload.eventId
      ) {
        return {
          accepted: false,
          retryable: true,
          code: "INVALID_ACKNOWLEDGEMENT"
        };
      }

      return { accepted: true };

    } catch {
      return {
        accepted: false,
        retryable: true,
        code: "NETWORK_OR_RESPONSE_ERROR"
      };
    }
  }

  return { dispatch };
}

module.exports = {
  ...createDispatcher(),
  createDispatcher,
  EVENT_URL
};
