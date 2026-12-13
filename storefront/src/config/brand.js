import env from "./env";

export const brand = Object.freeze({
  name: env.BRAND_NAME,
  appName: env.APP_NAME,
  currency: env.CURRENCY,
  locale: env.LOCALE,

  tagline: "Beauty begins with care.",

  logo: Object.freeze({
    url: "",
    alt: env.BRAND_NAME
  }),

  announcement: Object.freeze({
    enabled: true,
    text: "Discover your everyday beauty essentials",
    link: "/products"
  }),

  typography: Object.freeze({
    body: 'Inter, "Segoe UI", Arial, sans-serif',
    heading: 'Georgia, "Times New Roman", serif'
  }),

  theme: Object.freeze({
    primary: "#294638",
    accent: "#8A9A83",
    background: "#FAF7F2",
    surface: "#FFFFFF",
    text: "#252A26",
    muted: "#626B62",
    border: "#E3DED5",
    soft: "#E8EDE4",
    onPrimary: "#FFFFFF"
  }),

  hero: Object.freeze({
    eyebrow: "THE EVERYDAY BEAUTY EDIT",
    title: "Your skin. Your ritual.",
    description:
      "Discover beauty and personal care essentials for your everyday routine.",
    buttonText: "Explore products",
    buttonLink: "/products",
    imageUrl: "",
    imageAlt: ""
  }),

  homepage: Object.freeze({
    categoryTitle: "Find your beauty essentials",
    collectionTitle: "Explore our collections",
    productTitle: "Discover our products",
    featuredTitle: "Beauty favourites",
    newArrivalTitle: "New arrivals",
    showFeatured: true,
    showNewArrivals: true,
    productLimit: 8,
    categoryLimit: 8,
    collectionLimit: 4
  }),

  story: Object.freeze({
    enabled: true,
    title: "Make beauty part of your everyday.",
    description:
      "Explore our collection and find products that complement your personal care routine.",
    buttonText: "Explore our collection",
    buttonLink: "/products"
  }),

  contact: Object.freeze({
    email: "",
    phone: "",
    address: "",
    whatsapp: env.WHATSAPP_NUMBER
  }),

  social: Object.freeze({
    instagram: "",
    facebook: "",
    youtube: ""
  })
});
