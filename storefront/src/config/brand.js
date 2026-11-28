import env from "./env";

export const brand = Object.freeze({
  name: env.BRAND_NAME,
  appName: env.APP_NAME,
  tagline: "Discover your everyday beauty",
  currency: env.CURRENCY,
  locale: env.LOCALE,
  theme: Object.freeze({
    primary: "#405C48",
    accent: "#A8B89A",
    background: "#FAF9F6",
    surface: "#FFFFFF",
    text: "#202820"
  })
});
