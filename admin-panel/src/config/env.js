const apiBaseUrl = (
  import.meta.env.VITE_API_BASE_URL || ""
).trim().replace(/\/+$/, "");

if (!apiBaseUrl) {
  throw new Error("API base URL is not configured");
}

const parsedUrl = new URL(apiBaseUrl);

if (
  !["http:", "https:"].includes(parsedUrl.protocol) ||
  parsedUrl.username ||
  parsedUrl.password ||
  parsedUrl.search ||
  parsedUrl.hash
) {
  throw new Error("Invalid API base URL");
}

if (
  import.meta.env.PROD &&
  (
    parsedUrl.protocol !== "https:" ||
    ["localhost", "127.0.0.1", "[::1]"]
      .includes(parsedUrl.hostname)
  )
) {
  throw new Error(
    "Production API must use a non-local HTTPS URL"
  );
}

const env = Object.freeze({
  API_BASE_URL: apiBaseUrl,

  APP_NAME:
    import.meta.env.VITE_APP_NAME?.trim() ||
    "Beauty Commerce",

  BRAND_NAME:
    import.meta.env.VITE_BRAND_NAME?.trim() ||
    "Beauty Commerce",

  IS_DEVELOPMENT: import.meta.env.DEV,

  IS_PRODUCTION: import.meta.env.PROD
});

export default env;
