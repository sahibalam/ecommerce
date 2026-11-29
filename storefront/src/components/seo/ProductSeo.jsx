import { useMemo } from "react";

import { brand } from "../../config/brand";

import {
  getProductSeo,
  canonicalUrl,
  createProductStructuredData
} from "../../utils/seo";

import PageSeo from "./PageSeo";

export default function ProductSeo({ product }) {
  const path = `/products/${product.slug}`;

  const seo = getProductSeo(
    product,
    brand.name
  );

  const structuredData = useMemo(() => {
    const url = canonicalUrl(
      import.meta.env.VITE_SITE_URL,
      `/products/${product.slug}`
    );

    return createProductStructuredData(
      product,
      url
    );
  }, [product]);

  return (
    <PageSeo
      {...seo}
      path={path}
      structuredData={structuredData}
    />
  );
}
