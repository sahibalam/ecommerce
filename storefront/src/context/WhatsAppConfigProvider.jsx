import { useEffect, useState } from "react";

import env from "../config/env";

import {
  WhatsAppConfigContext,
  disabledWhatsApp
} from "./WhatsAppConfigContext";

import {
  parseWhatsAppConfig
} from "../utils/whatsappConfig";

export default function WhatsAppConfigProvider({ children }) {
  const [config, setConfig] = useState(disabledWhatsApp);

  useEffect(() => {
    let active = true;
    let controller;

    async function refresh() {
      controller?.abort();

      const request = new AbortController();
      controller = request;

      const timeout = setTimeout(
        () => request.abort(),
        8000
      );

      try {
        const response = await fetch(
          env.API_BASE_URL + "/storefront/integrations/whatsapp",
          {
            signal: request.signal,
            credentials: "omit",
            cache: "no-store",
            redirect: "error",
            headers: { Accept: "application/json" }
          }
        );

        if (!response.ok) {
          throw new Error("Configuration unavailable");
        }

        const result = parseWhatsAppConfig(
          await response.json()
        );

        if (active && controller === request) {
          setConfig(result);
        }

      } catch {
        if (active && controller === request) {
          setConfig(disabledWhatsApp);
        }
      } finally {
        clearTimeout(timeout);
      }
    }

    refresh();

    function onFocus() {
      refresh();
    }

    function onVisibility() {
      if (document.visibilityState === "visible") {
        refresh();
      }
    }

    window.addEventListener("focus", onFocus);

    document.addEventListener(
      "visibilitychange",
      onVisibility
    );

    const interval = setInterval(() => {
      if (document.visibilityState === "visible") {
        refresh();
      }
    }, 120000);

    return () => {
      active = false;
      controller?.abort();
      clearInterval(interval);
      window.removeEventListener("focus", onFocus);

      document.removeEventListener(
        "visibilitychange",
        onVisibility
      );
    };
  }, []);

  return (
    <WhatsAppConfigContext.Provider value={config}>
      {children}
    </WhatsAppConfigContext.Provider>
  );
}
