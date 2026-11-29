import { useEffect } from "react";

import {
  normalizeSiteUrl,
  canonicalUrl,
  serializeStructuredData
} from "../../utils/seo";

const siteUrl = normalizeSiteUrl(
  import.meta.env.VITE_SITE_URL
);

const indexingEnabled =
  import.meta.env.PROD &&
  import.meta.env.VITE_INDEXING_ENABLED === "true" &&
  Boolean(siteUrl);

function setMeta(attribute, key, content) {
  let element = document.head.querySelector(
    `meta[${attribute}="${key}"]`
  );

  if (!element) {
    element = document.createElement("meta");
    element.setAttribute(attribute, key);
    document.head.appendChild(element);
  }

  element.setAttribute("content", content);
}

function removeMeta(attribute, key) {
  document.head.querySelectorAll(
    `meta[${attribute}="${key}"]`
  ).forEach(element => element.remove());
}

export default function PageSeo({
  title,
  description,
  path,
  indexable = false,
  type = "website",
  structuredData = null
}) {
  useEffect(() => {
    const owner = Symbol("seo-owner");

    if (
      type !== "product" &&
      document.head.dataset.productSeoPath === path
    ) {
      return;
    }

    if (type === "product") {
      document.head.dataset.productSeoPath = path;
    } else {
      delete document.head.dataset.productSeoPath;
    }

    document.head.__storefrontSeoOwner = owner;
    const canonical = canonicalUrl(siteUrl, path);

    document.title = title;

    setMeta("name", "description", description);

    setMeta(
      "name",
      "robots",
      indexingEnabled && indexable
        ? "index, follow"
        : "noindex, follow"
    );

    setMeta("property", "og:title", title);
    setMeta("property", "og:description", description);
    setMeta("property", "og:type", type);

    setMeta("name", "twitter:card", "summary");
    setMeta("name", "twitter:title", title);
    setMeta("name", "twitter:description", description);

    document.head.querySelectorAll(
      'link[rel="canonical"]'
    ).forEach(element => element.remove());

    if (canonical && indexable) {
      const link = document.createElement("link");

      link.rel = "canonical";
      link.href = canonical;

      document.head.appendChild(link);

      setMeta("property", "og:url", canonical);
    } else {
      removeMeta("property", "og:url");
    }

    document.getElementById(
      "storefront-product-schema"
    )?.remove();

    if (
      indexingEnabled &&
      indexable &&
      canonical &&
      structuredData
    ) {
      const script = document.createElement("script");

      script.id = "storefront-product-schema";
      script.type = "application/ld+json";
      script.textContent =
        serializeStructuredData(structuredData);

      document.head.appendChild(script);
    }

    return () => {
      if (document.head.__storefrontSeoOwner !== owner) {
        return;
      }

      delete document.head.__storefrontSeoOwner;
      delete document.head.dataset.productSeoPath;

      document.getElementById(
        "storefront-product-schema"
      )?.remove();
    };
  }, [
    title,
    description,
    path,
    indexable,
    type,
    structuredData
  ]);

  return null;
}
