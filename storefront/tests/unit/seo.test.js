import test from "node:test";
import assert from "node:assert/strict";

import {
  normalizeSiteUrl,
  cleanSeoText,
  canonicalUrl,
  getRouteSeo,
  getProductSeo,
  createProductStructuredData,
  serializeStructuredData,
  createRobotsFile,
  createSitemap
} from "../../src/utils/seo.js";

const origin = "https://beauty-store.example.in";

const product = {
  name: "Vitamin C Face Serum",
  slug: "vitamin-c-face-serum",
  brandName: "Test Beauty",
  productType: "simple",
  currency: "INR",
  sku: "SERUM-30",
  price: {
    min: 49900,
    max: 49900
  },
  inStock: true,
  shortDescription: "A face serum.",
  variants: []
};

test("Valid HTTPS site origin", () => {
  assert.equal(normalizeSiteUrl(origin), origin);
});

test("Missing site origin", () => {
  assert.equal(normalizeSiteUrl(""), null);
});

for (const value of [
  "http://beauty-store.in",
  "https://localhost",
  "https://127.0.0.1",
  "https://example.com",
  "https://api.example.invalid",
  "https://beauty-store.in/shop",
  "https://beauty-store.in?token=123",
  "https://user:password@beauty-store.in",
  "https://beauty-store.in#fragment",
  "https://beauty-store.in:8443",
  "https://192.168.1.10"
]) {
  test(`Reject unsafe site origin: ${value}`, () => {
    assert.equal(normalizeSiteUrl(value), null);
  });
}

test("SEO text normalized", () => {
  assert.equal(
    cleanSeoText("  Hello   beauty  "),
    "Hello beauty"
  );
});

test("HTML tags removed from metadata", () => {
  assert.equal(
    cleanSeoText("<b>Face Serum</b>"),
    "Face Serum"
  );
});

test("Metadata length limited", () => {
  assert.equal(
    cleanSeoText("a".repeat(500)).length,
    160
  );
});

test("Canonical homepage", () => {
  assert.equal(
    canonicalUrl(origin, "/"),
    `${origin}/`
  );
});

test("Canonical product URL", () => {
  assert.equal(
    canonicalUrl(origin, "/products/serum"),
    `${origin}/products/serum`
  );
});

test("Canonical removes trailing slash", () => {
  assert.equal(
    canonicalUrl(origin, "/products/"),
    `${origin}/products`
  );
});

test("External canonical path rejected", () => {
  assert.equal(
    canonicalUrl(origin, "//other-site.in"),
    null
  );
});

test("Query string canonical rejected", () => {
  assert.equal(
    canonicalUrl(origin, "/products?q=serum"),
    null
  );
});

test("Path traversal canonical rejected", () => {
  assert.equal(
    canonicalUrl(origin, "/products/../admin"),
    null
  );
});

test("Home route SEO", () => {
  const seo = getRouteSeo("/", "", "Test Beauty");
  assert.equal(seo.indexable, true);
  assert.match(seo.title, /Test Beauty/);
});

test("Shop route indexable", () => {
  assert.equal(
    getRouteSeo("/products", "", "Test").indexable,
    true
  );
});

test("Filtered shop route not indexable", () => {
  assert.equal(
    getRouteSeo(
      "/products",
      "?q=serum",
      "Test"
    ).indexable,
    false
  );
});

for (const route of [
  "/search",
  "/account",
  "/cart",
  "/unknown",
  "/products/unknown"
]) {
  test(`Route defaults to noindex: ${route}`, () => {
    assert.equal(
      getRouteSeo(route, "", "Test").indexable,
      false
    );
  });
}

test("Product title generated from actual data", () => {
  assert.equal(
    getProductSeo(product, "Store").title,
    "Vitamin C Face Serum | Test Beauty"
  );
});

test("Custom product SEO fields preserved", () => {
  const seo = getProductSeo({
    ...product,
    seoTitle: "Custom Title",
    seoDescription: "Custom Description"
  }, "Store");

  assert.equal(seo.title, "Custom Title");
  assert.equal(seo.description, "Custom Description");
});

test("Simple product structured data", () => {
  const data = createProductStructuredData(
    product,
    `${origin}/products/serum`
  );

  assert.equal(data["@type"], "Product");
  assert.equal(data.offers["@type"], "Offer");
  assert.equal(data.offers.price, "499.00");
  assert.equal(data.offers.priceCurrency, "INR");
});

test("Actual stock availability", () => {
  const data = createProductStructuredData(
    { ...product, inStock: false },
    `${origin}/products/serum`
  );

  assert.equal(
    data.offers.availability,
    "https://schema.org/OutOfStock"
  );
});

test("Variable product price range", () => {
  const data = createProductStructuredData({
    ...product,
    productType: "variable",
    price: { min: 29900, max: 74900 },
    variants: [{}, {}, {}]
  }, `${origin}/products/serum`);

  assert.equal(data.offers["@type"], "AggregateOffer");
  assert.equal(data.offers.lowPrice, "299.00");
  assert.equal(data.offers.highPrice, "749.00");
  assert.equal(data.offers.offerCount, 3);
});

test("No fabricated reviews or ratings", () => {
  const data = createProductStructuredData(
    product,
    `${origin}/products/serum`
  );

  assert.equal("aggregateRating" in data, false);
  assert.equal("review" in data, false);
});

test("No temporary signed image URL in schema", () => {
  const data = createProductStructuredData({
    ...product,
    images: [{
      url: "https://storage.example.in/image?signature=test"
    }]
  }, `${origin}/products/serum`);

  assert.equal("image" in data, false);
});

test("Invalid structured data price rejected", () => {
  assert.equal(
    createProductStructuredData({
      ...product,
      price: { min: -1, max: 10 }
    }, origin),
    null
  );
});

test("Missing canonical prevents structured data", () => {
  assert.equal(
    createProductStructuredData(product, null),
    null
  );
});

test("JSON-LD script escaping", () => {
  const value = serializeStructuredData({
    name: "</script><script>alert(1)</script>"
  });

  assert.equal(value.includes("<"), false);
  assert.equal(
    JSON.parse(value).name,
    "</script><script>alert(1)</script>"
  );
});

test("Default robots file blocks crawling", () => {
  assert.match(createRobotsFile(), /Disallow: \//);
});

test("Sitemap contains canonical public URLs", () => {
  const xml = createSitemap(
    origin,
    ["/", "/products", "/products/serum"]
  );

  assert.match(xml, /<urlset/);
  assert.ok(xml.includes(
    `${origin}/products/serum`
  ));
});

test("Sitemap deduplicates paths", () => {
  const xml = createSitemap(origin, ["/", "/"]);

  assert.equal(
    xml.match(/<loc>/g).length,
    1
  );
});

test("Sitemap requires valid production origin", () => {
  assert.throws(() =>
    createSitemap("http://localhost", ["/"])
  );
});
