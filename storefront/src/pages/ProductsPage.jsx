import { useCallback } from "react";
import {
  useParams,
  useSearchParams
} from "react-router-dom";

import catalogService from "../services/catalogService";
import useCatalogQuery from "../hooks/useCatalogQuery";
import ProductCard from "../components/product/ProductCard";

import {
  LoadingState,
  ErrorState,
  EmptyState
} from "../components/common/AsyncState";

export default function ProductsPage({ type = "all" }) {
  const { slug } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();

  const search = searchParams.get("q")?.trim() || "";

  const rawPage = Number(searchParams.get("page") || 1);

  const page = Number.isSafeInteger(rawPage) &&
    rawPage >= 1 && rawPage <= 1000
    ? rawPage
    : 1;

  const loader = useCallback(signal => {
    const params = { page, limit: 20 };

    if (type === "category") params.category = slug;
    if (type === "collection") params.collection = slug;
    if (type === "search" && search) params.search = search;

    return catalogService.getProducts(params, signal);
  }, [type, slug, search, page]);

  const { data, loading, error, retry } =
    useCatalogQuery(loader);

  function changePage(next) {
    const params = new URLSearchParams(searchParams);
    params.set("page", String(next));
    setSearchParams(params);
  }

  return (
    <section className="section">
      <h1>
        {type === "search"
          ? `Search: ${search || "All products"}`
          : slug
            ? slug.replaceAll("-", " ")
            : "All products"}
      </h1>

      {loading && <LoadingState />}

      {error && (
        <ErrorState message={error} onRetry={retry} />
      )}

      {data && (
        <>
          <p>{data.pagination.total} products</p>

          {data.items.length ? (
            <div className="product-grid">
              {data.items.map(product => (
                <ProductCard
                  key={product.id}
                  product={product}
                />
              ))}
            </div>
          ) : <EmptyState />}

          <div className="pagination">
            <button
              disabled={page <= 1}
              onClick={() => changePage(page - 1)}
            >
              Previous
            </button>

            <span>
              Page {page} of {Math.max(
                1,
                data.pagination.totalPages
              )}
            </span>

            <button
              disabled={
                page >= data.pagination.totalPages ||
                page >= 1000
              }
              onClick={() => changePage(page + 1)}
            >
              Next
            </button>
          </div>
        </>
      )}
    </section>
  );
}
