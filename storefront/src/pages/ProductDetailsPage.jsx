import { useCallback } from "react";
import { Link, useParams } from "react-router-dom";
import catalogService from "../services/catalogService";
import useCatalogQuery from "../hooks/useCatalogQuery";
import { formatPriceRange } from "../utils/formatPrice";

import {
  LoadingState,
  ErrorState
} from "../components/common/AsyncState";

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
    <section className="section">
      <Link to="/products">Back to products</Link>

      <div className="product-detail">
        <div className="detail-gallery">
          {data.images.map(image => (
            <img
              key={image.id}
              src={image.url}
              alt={image.altText || data.name}
              referrerPolicy="no-referrer"
            />
          ))}
        </div>

        <div>
          <small>{data.brandName}</small>
          <h1>{data.name}</h1>
          <h2>{formatPriceRange(data.price)}</h2>
          <p>{data.shortDescription}</p>

          <p className={
            data.inStock ? "in-stock" : "out-of-stock"
          }>
            {data.inStock ? "In stock" : "Out of stock"}
          </p>

          <p className="description">{data.description}</p>

          {data.variants.length > 0 && (
            <p>
              {data.variants.length} available product options
            </p>
          )}

          <button className="button" disabled>
            Add to cart — coming soon
          </button>
        </div>
      </div>
    </section>
  );
}
