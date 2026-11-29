import ProductSeo from "../components/seo/ProductSeo";
import { useCallback, useState } from "react";
import { Link, useParams } from "react-router-dom";

import catalogService from "../services/catalogService";
import useCatalogQuery from "../hooks/useCatalogQuery";

import {
  LoadingState,
  ErrorState
} from "../components/common/AsyncState";

import ProductGallery from "../components/product/ProductGallery";
import ProductPurchase from "../components/product/ProductPurchase";
import ProductInformation from "../components/product/ProductInformation";
import RelatedProducts from "../components/product/RelatedProducts";

import {
  getInitialVariant,
  selectVariant
} from "../utils/productSelection";

function ProductDetailsContent({ product, onRefresh }) {
  const [selectedId, setSelectedId] = useState(null);
  const [quantity, setQuantity] = useState(1);

  const variant = selectVariant(product, selectedId)
    || getInitialVariant(product);

  function changeVariant(id) {
    const next = selectVariant(product, id);

    if (!next) return;

    setSelectedId(next.id);
    setQuantity(1);
  }

  return (
    <section className="section premium-product-detail">
      <ProductSeo product={product} />
      <nav
        className="pd-breadcrumb"
        aria-label="Breadcrumb"
      >
        <Link to="/">Home</Link>
        <span>/</span>
        <Link to="/products">Shop</Link>

        {product.category && (
          <>
            <span>/</span>
            <Link
              to={`/categories/${product.category.slug}`}
            >
              {product.category.name}
            </Link>
          </>
        )}

        <span>/</span>
        <span aria-current="page">{product.name}</span>
      </nav>

      <div className="pd-layout">
        <div>
          <ProductGallery
            key={`${product.id}:${variant?.id || "simple"}`}
            product={product}
            variant={variant}
          />

          <button
            type="button"
            className="pd-refresh"
            onClick={onRefresh}
          >
            Refresh product information
          </button>
        </div>

        <ProductPurchase
          product={product}
          variant={variant}
          onVariantChange={changeVariant}
          quantity={quantity}
          onQuantityChange={setQuantity}
        />
      </div>

      <ProductInformation
        product={product}
        variant={variant}
      />

      <RelatedProducts product={product} />
    </section>
  );
}

export default function ProductDetailsPage() {
  const { slug } = useParams();

  const loader = useCallback(
    signal => catalogService.getProduct(slug, signal),
    [slug]
  );

  const { data, loading, error, retry } =
    useCatalogQuery(loader);

  if (loading) return <LoadingState />;

  if (error) {
    return (
      <ErrorState message={error} onRetry={retry} />
    );
  }

  if (!data) return null;

  return (
    <ProductDetailsContent
      key={data.id}
      product={data}
      onRefresh={retry}
    />
  );
}
