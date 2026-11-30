import { normalizeWhatsAppNumber } from "../utils/whatsapp.js";

export function validateEnv(source, production = false) {
  const rawUrl = String(
    source.VITE_API_BASE_URL || ""
  ).trim();

  let url;

  try {
    url = new URL(rawUrl);
  } catch {
    throw new Error("Invalid storefront API URL");
  }

  if (
    !["http:", "https:"].includes(url.protocol) ||
    url.username ||
    url.password ||
    url.search ||
    url.hash ||
    !/\/api\/v1\/?$/.test(url.pathname)
  ) {
    throw new Error("Invalid storefront API configuration");
  }

  if (
    production &&
    (
      url.protocol !== "https:" ||
      /^(localhost|127\.|0\.0\.0\.0|\[::1\])/i.test(url.hostname)
    )
  ) {
    throw new Error(
      "Production requires a non-local HTTPS API URL"
    );
  }

  const appName = String(
    source.VITE_APP_NAME || "Beauty Commerce"
  ).trim();

  const brandName = String(
    source.VITE_BRAND_NAME || appName
  ).trim();

  const currency = source.VITE_CURRENCY || "INR";
  const locale = source.VITE_LOCALE || "en-IN";

  if (!appName || !brandName) {
    throw new Error("Invalid storefront branding");
  }

  if (currency !== "INR") {
    throw new Error("Unsupported storefront currency");
  }

  new Intl.NumberFormat(locale, {
    style: "currency",
    currency
  });

  const rawWhatsAppNumber = String(
    source.VITE_WHATSAPP_NUMBER || ""
  ).trim();

  const whatsappNumber =
    normalizeWhatsAppNumber(rawWhatsAppNumber);

  if (rawWhatsAppNumber && !whatsappNumber) {
    throw new Error("Invalid storefront WhatsApp number");
  }

  return Object.freeze({
    WHATSAPP_NUMBER: whatsappNumber,
    API_BASE_URL: url.href.replace(/\/+$/, ""),
    APP_NAME: appName,
    BRAND_NAME: brandName,
    CURRENCY: currency,
    LOCALE: locale,
    IS_PRODUCTION: production
  });
}
