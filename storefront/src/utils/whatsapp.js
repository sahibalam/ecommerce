export function normalizeWhatsAppNumber(value) {
  if (typeof value !== "string") return "";

  const number = value.trim()
    .replace(/[\s()-]/g, "")
    .replace(/^\+/, "");

  return /^[1-9][0-9]{7,14}$/.test(number)
    ? number
    : "";
}

function cleanText(value) {
  return typeof value === "string"
    ? value.replace(/[\u0000-\u001f\u007f]/g, " ")
        .trim().slice(0, 200)
    : "";
}

export function buildWhatsAppUrl(number, message = "") {
  const normalized = normalizeWhatsAppNumber(number);

  if (!normalized) return null;

  const url = new URL("https://wa.me/" + normalized);

  if (typeof message === "string" && message.trim()) {
    url.searchParams.set("text", message.trim().slice(0, 2000));
  }

  return url.href;
}

export function buildGeneralEnquiry(brandName) {
  const name = cleanText(brandName);

  return name
    ? "Hi " + name + "! I would like to know more about your products."
    : "Hi! I would like to know more about your products.";
}

export function safeProductUrl(value) {
  try {
    const url = new URL(value);

    if (
      !["http:", "https:"].includes(url.protocol) ||
      url.username ||
      url.password ||
      !/^\/products\/[^/]+\/?$/.test(url.pathname)
    ) {
      return "";
    }

    url.search = "";
    url.hash = "";

    return url.href;
  } catch {
    return "";
  }
}

export function buildProductEnquiry({
  productName,
  variantLabel,
  productUrl
} = {}) {
  const name = cleanText(productName);
  const variant = cleanText(variantLabel);
  const url = safeProductUrl(productUrl);

  if (!name) return buildGeneralEnquiry("");

  const lines = [
    "Hi! I am interested in this product.",
    "",
    "Product: " + name
  ];

  if (variant) lines.push("Option: " + variant);
  if (url) lines.push("Product link: " + url);

  lines.push("", "Could you please share more details?");

  return lines.join("\n");
}
