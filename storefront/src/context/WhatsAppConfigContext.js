import { createContext } from "react";

export const disabledWhatsApp = Object.freeze({
  enabled: false,
  whatsappNumber: ""
});

export const WhatsAppConfigContext =
  createContext(disabledWhatsApp);
