import { useCallback } from "react";
import { Link } from "react-router-dom";
import { brand } from "../config/brand";
import catalogService from "../services/catalogService";
import useCatalogQuery from "../hooks/useCatalogQuery";
import ProductCard from "../components/product/ProductCard";

import {
  LoadingState,
  ErrorState,
  EmptyState
} from "../components/common/AsyncState";

export default function HomePage() {
  const loader = useCallback(async signal => {
    const [categories, collections, products] =
      await Promise.all([
        catalogService.getCategories({}, signal),
        catalogService.getCollections({}, signal),
        catalogService.getProducts({ limit: 8 }, signal)
      ]);

    return { categories, collections, products };
  }, []);

  const { data, loading, error, retry } =
    useCatalogQuery(loader);

  return (
    <>
      <section className="hero">
        <small>WELCOME TO {brand.name.toUpperCase()}</small>
        <h1>{brand.tagline}</h1>
        <p>Explore our beauty and personal care collection.</p>
        <Link className="button" to="/products">
          Explore products
        </Link>
      </section>

      {loading && <LoadingState />}

      {error && (
        <ErrorState message={error} onRetry={retry} />
      )}

      {data && (
        <>
          <section className="section">
            <h2>Shop by category</h2>
            <div className="catalog-links">
              {data.categories.items.map(item => (
                <Link
                  key={item.id}
                  to={`/categories/${item.slug}`}
                >
                  {item.name}
                </Link>
              ))}
            </div>
          </section>

          <section className="section">
            <h2>Collections</h2>
            <div className="catalog-links">
              {data.collections.items.map(item => (
                <Link
                  key={item.id}
                  to={`/collections/${item.slug}`}
                >
                  {item.name}
                </Link>
              ))}
            </div>
          </section>

          <section className="section">
            <h2>Discover our products</h2>

            {data.products.items.length ? (
              <div className="product-grid">
                {data.products.items.map(product => (
                  <ProductCard
                    key={product.id}
                    product={product}
                  />
                ))}
              </div>
            ) : <EmptyState />}
          </section>
        </>
      )}
    </>
  );
}
