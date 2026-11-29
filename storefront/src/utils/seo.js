export function normalizeSiteUrl(value) {
  if (!value) return null;

  try {
    const url = new URL(value);
    const host = url.hostname.toLowerCase();

    if (
      url.protocol !== "https:" ||
      url.username ||
      url.password ||
      url.port ||
      url.search ||
      url.hash ||
      url.pathname !== "/" ||
      !host.includes(".") ||
      host === "localhost" ||
      /^(127\.|10\.|192\.168\.|172\.)/.test(host) ||
      /^\d+\.\d+\.\d+\.\d+$/.test(host) ||
      /\.(invalid|test|local|example|localhost)$/.test(host) ||
      /^(www\.)?example\.(com|net|org)$/.test(host)
    ) {
      return null;
    }

    return url.origin;
  } catch {
    return null;
  }
}

export function cleanSeoText(value, maxLength = 160) {
  if (typeof value !== "string") return "";

  return Array.from(
    value
      .replace(/<[^>]*>/g, " ")
      .replace(/\s+/g, " ")
      .trim()
  ).slice(0, maxLength).join("");
}

export function canonicalUrl(siteUrl, path) {
  const origin = normalizeSiteUrl(siteUrl);

  if (
    !origin ||
    typeof path !== "string" ||
    !/^\/(?:[a-z0-9-]+\/?)*$/.test(path)
  ) {
    return null;
  }

  return `${origin}${path === "/" ? "/" : path.replace(/\/$/, "")}`;
}

export function getRouteSeo(path, search, brandName) {
  const brand = cleanSeoText(brandName, 80);

  let title = brand;
  let description =
    `Explore beauty and personal care products from ${brand}.`;

  let indexable = false;

  if (path === "/") {
    title = `${brand} | Beauty & Personal Care`;
    indexable = true;
  } else if (path === "/products") {
    title = `Shop Beauty Products | ${brand}`;
    indexable = true;
  } else if (path === "/search") {
    title = `Search Products | ${brand}`;
  } else if (path === "/checkout") {
    title = `Checkout | ${brand}`;
  } else if (path === "/cart") {
    title = `Shopping Bag | ${brand}`;
  } else if (path === "/login") {
    title = `Sign In | ${brand}`;
  } else if (path === "/register") {
    title = `Create Account | ${brand}`;
  } else if (path === "/account/security") {
    title = `Account Security | ${brand}`;
  } else if (path === "/account/addresses") {
    title = `Saved Addresses | ${brand}`;
  } else if (path === "/account/orders") {
    title = `My Orders | ${brand}`;
    description = "View your order history.";
  } else if (
    path.length === 40 &&
    /^\/account\/orders\/[a-f0-9]{24}$/i.test(path)
  ) {
    title = `Order Details | ${brand}`;
    description = "View your order details.";
  } else if (path === "/account") {
    title = `My Account | ${brand}`;
  } else if (path === "/about") {
    title = `About Us | ${brand}`;
  } else if (path === "/contact") {
    title = `Contact Us | ${brand}`;
  } else if (
    /^\/(categories|collections|products)\/[a-z0-9-]+$/.test(path)
  ) {
    const name = path.split("/").at(-1)
      .replaceAll("-", " ");

    title = `${name.charAt(0).toUpperCase()}${name.slice(1)} | ${brand}`;
    description = `Explore ${name} at ${brand}.`;
  } else {
    title = `Page Not Found | ${brand}`;
  }

  return {
    title: cleanSeoText(title, 100),
    description: cleanSeoText(description),
    indexable: indexable && !search,
    type: "website"
  };
}

export function getProductSeo(product, brandName) {
  const name = cleanSeoText(product.name, 150);

  const brand = cleanSeoText(
    product.brandName || brandName,
    80
  );

  return {
    title: cleanSeoText(
      product.seoTitle || `${name} | ${brand}`,
      100
    ),

    description: cleanSeoText(
      product.seoDescription ||
      product.shortDescription ||
      product.description ||
      `Discover ${name} from ${brand}.`
    ),

    type: "product",
    indexable: true
  };
}

export function createProductStructuredData(product, url) {
  if (
    !url ||
    !product?.name ||
    !product.price ||
    !["simple", "variable"].includes(product.productType)
  ) {
    return null;
  }

  const price = product.price;

  if (
    !Number.isSafeInteger(price.min) ||
    !Number.isSafeInteger(price.max) ||
    price.min <= 0 ||
    price.max < price.min
  ) {
    return null;
  }

  const availability = product.inStock
    ? "https://schema.org/InStock"
    : "https://schema.org/OutOfStock";

  const data = {
    "@context": "https://schema.org",
    "@type": "Product",
    name: product.name,
    url,
    description: cleanSeoText(
      product.shortDescription || product.description,
      500
    )
  };

  if (product.brandName) {
    data.brand = {
      "@type": "Brand",
      name: product.brandName
    };
  }

  if (product.sku) {
    data.sku = product.sku;
  }

  if (product.productType === "variable") {
    data.offers = {
      "@type": "AggregateOffer",
      priceCurrency: product.currency,
      lowPrice: (price.min / 100).toFixed(2),
      highPrice: (price.max / 100).toFixed(2),
      offerCount: product.variants.length,
      availability,
      url
    };
  } else {
    data.offers = {
      "@type": "Offer",
      priceCurrency: product.currency,
      price: (price.min / 100).toFixed(2),
      availability,
      url
    };
  }

  return data;
}

export function serializeStructuredData(data) {
  return JSON.stringify(data)
    .replace(/</g, "\\u003c")
    .replace(/>/g, "\\u003e")
    .replace(/&/g, "\\u0026");
}

export function createRobotsFile() {
  return "User-agent: *\nDisallow: /\n";
}

export function createSitemap(siteUrl, paths) {
  const origin = normalizeSiteUrl(siteUrl);

  if (!origin) {
    throw new Error("Valid production site URL required");
  }

  const urls = [...new Set(paths)]
    .map(path => canonicalUrl(origin, path))
    .filter(Boolean);

  return [
    "<?xml version=\"1.0\" encoding=\"UTF-8\"?>",
    "<urlset xmlns=\"http://www.sitemaps.org/schemas/sitemap/0.9\">",
    ...urls.map(url => `  <url><loc>${url}</loc></url>`),
    "</urlset>",
    ""
  ].join("\n");
}
