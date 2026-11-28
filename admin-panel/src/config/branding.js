import env from "./env";

const branding = Object.freeze({
  appName: env.APP_NAME,

  brandName: env.BRAND_NAME,

  panelName: "Admin Panel",

  logoUrl: null,

  theme: Object.freeze({
    primary: "#173B50",
    primaryHover: "#24536B",
    accent: "#0D9488",
    background: "#F8FAFC",
    surface: "#FFFFFF",
    text: "#0F172A",
    muted: "#64748B",
    border: "#E2E8F0",
    success: "#16A34A",
    danger: "#DC2626",
    warning: "#D97706"
  })
});

export default branding;
