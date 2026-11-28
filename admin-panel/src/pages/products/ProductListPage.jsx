import { useEffect, useState } from "react";
import { Link } from "react-router-dom";

import {
  Package,
  PackagePlus,
  Search,
  RefreshCw,
  Pencil,
  ChevronLeft,
  ChevronRight
} from "lucide-react";

import { listProducts } from "../../services/productService";

import {
  canEditProduct,
  productEditPath
} from "../../utils/productRouting";

import { displayProductPrice } from "../../utils/variantListPresentation";

import {
  productDetailsPath
} from "../../utils/productReadOnly";

import {
  buildAdvancedProductQuery
} from "../../utils/productListFilters";

import ProductListFilters from "../../components/products/ProductListFilters";

import ProductInventoryStatus from "../../components/products/ProductInventoryStatus";

import ProductSummary from "../../components/products/ProductSummary";

import ProductThumbnail from "../../components/products/ProductThumbnail";

import {
  getThumbnailRefreshDelay
} from "../../utils/productListPresentation";

import "../../styles/products.css";
import "../../styles/product-list.css";
import "../../styles/product-readonly.css";

export default function ProductListPage() {
  const [searchInput, setSearchInput] = useState("");
  const [query, setQuery] = useState(() =>
    buildAdvancedProductQuery()
  );

  const [result, setResult] = useState({
    items: [],
    counts: null,
    pagination: {
      total: 0,
      totalPages: 0
    }
  });

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [reload, setReload] = useState(0);

  useEffect(() => {
    const controller = new AbortController();

    async function load() {
      setLoading(true);
      setError("");

      try {
        const data = await listProducts(
          query,
          controller.signal
        );

        if (controller.signal.aborted) return;

        if (
          !Array.isArray(data.items) ||
          !Number.isInteger(data.pagination?.total) ||
          !Number.isInteger(data.pagination?.totalPages)
        ) {
          throw new Error("Invalid product list");
        }

        setResult(data);
      } catch {
        if (!controller.signal.aborted) {
          setError("Unable to load products. Please retry.");
        }
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }
    }

    const timer = setTimeout(load, 0);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query, reload]);

  useEffect(() => {
    if (loading || error) return;

    const delay = getThumbnailRefreshDelay(result.items);

    if (delay === null) return;

    const timer = setTimeout(() => {
      setReload(value => value + 1);
    }, delay);

    return () => clearTimeout(timer);
  }, [result.items, loading, error]);

  function changeQuery(values) {
    setLoading(true);
    setError("");

    setQuery(previous =>
      buildAdvancedProductQuery({
        ...previous,
        ...values
      })
    );
  }

  function search(event) {
    event.preventDefault();

    changeQuery({
      search: searchInput,
      page: 1
    });
  }

  function resetFilters() {
    setSearchInput("");
    setLoading(true);
    setError("");
    setQuery(buildAdvancedProductQuery());
  }

  const { items, pagination } = result;

  return (
    <div className="product-create-page product-list-page">
      <div className="product-page-heading">
        <div className="product-heading-title">
          <Package size={28} />
          <div>
            <h1>Products</h1>
            <p>Manage your product catalog.</p>
          </div>
        </div>

        <Link
          to="/products/new"
          className="product-button product-button-primary"
        >
          <PackagePlus size={18} />
          Add Product
        </Link>
      </div>

      <ProductSummary
        counts={error ? null : result.counts}
        status={query.status}
        disabled={loading}
        onSelect={status => changeQuery({
          status,
          page: 1
        })}
      />

      <div className="product-list-panel">
        <div className="product-list-toolbar">
          <form
            className="product-list-search"
            onSubmit={search}
          >
            <input
              aria-label="Search products"
              placeholder="Search name, product/variant SKU or brand..."
              value={searchInput}
              maxLength={100}
              onChange={event =>
                setSearchInput(event.target.value)
              }
            />

            <button
              type="submit"
              className="product-button product-button-primary"
              disabled={loading}
            >
              <Search size={16} />
              Search
            </button>
          </form>

          <select
            aria-label="Product status"
            value={query.status}
            disabled={loading}
            onChange={event =>
              changeQuery({
                status: event.target.value,
                page: 1
              })
            }
          >
            <option value="all">All statuses</option>
            <option value="draft">Draft</option>
            <option value="published">Published</option>
            <option value="archived">Archived</option>
          </select>

          <button
            type="button"
            className="product-button product-button-secondary"
            disabled={loading}
            onClick={() => {
              setLoading(true);
              setReload(value => value + 1);
            }}
          >
            <RefreshCw size={16} />
            Refresh
          </button>
        </div>

        <ProductListFilters
          query={query}
          disabled={loading}
          onChange={changeQuery}
          onReset={resetFilters}
        />

        {loading ? (
          <p role="status" className="product-list-empty">
            Loading products...
          </p>
        ) : error ? (
          <div role="alert"
            className="product-alert product-alert-error">
            {error}
          </div>
        ) : (
          <>
            <p className="product-list-count">
              {pagination.total} products found
            </p>

            {items.length === 0 ? (
              <div className="product-list-empty">
                <Package size={36} />
                <h3>No products found</h3>
                <p>Create a product or change your filters.</p>
                {query.page > 1 && (
                  <button
                    type="button"
                    className="product-button product-button-secondary"
                    onClick={() => changeQuery({ page: 1 })}
                  >
                    Return to first page
                  </button>
                )}
              </div>
            ) : (
              <div className="product-list-table-wrap">
                <table className="product-list-table">
                  <thead>
                    <tr>
                      <th>Product</th>
                      <th>SKU</th>
                      <th>Category</th>
                      <th>Price</th>
                      <th>Stock</th>
                      <th>Status</th>
                      <th>Action</th>
                    </tr>
                  </thead>

                  <tbody>
                    {items.map(item => (
                      <tr key={item._id}>
                        <td>
                          <div className="product-list-identity">
                            <ProductThumbnail product={item} />

                            <div>
                              <strong>{item.name}</strong>
                              <small>{item.brandName || item.slug}</small>
                              <small>
                                {item.productType === "variable"
                                  ? `Variable · ${item.variantSummary?.variantCount ?? 0} variants`
                                  : "Simple product"}
                              </small>
                            </div>
                          </div>
                        </td>
                        <td>{item.sku}</td>
                        <td>{item.categoryId?.name || "—"}</td>
                        <td>{displayProductPrice(item)}</td>
                        <td>
                          <ProductInventoryStatus
                            product={item}
                          />
                        </td>
                        <td>
                          <span className={
                            `product-status product-status-${item.status}`
                          }>
                            {item.status}
                          </span>
                        </td>
                        <td>
                          <div className="readonly-list-actions">
                          {canEditProduct(item) && (
                            <Link
                              to={productDetailsPath(item._id)}
                              className="product-button product-button-secondary"
                            >
                              View
                            </Link>
                          )}
                          {canEditProduct(item) ? (
                            <Link
                              to={productEditPath(item._id)}
                              className="product-button product-button-secondary"
                            >
                              <Pencil size={15} />
                              Edit
                            </Link>
                          ) : (
                            <Link
                              to={productDetailsPath(item._id)}
                              className="product-button product-button-secondary"
                            >
                              {item.status === "published"
                                ? "Manage"
                                : "View"}
                            </Link>
                          )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            <div className="product-list-pagination">
              <button
                type="button"
                className="product-button product-button-secondary"
                disabled={query.page <= 1}
                onClick={() =>
                  changeQuery({ page: query.page - 1 })
                }
              >
                <ChevronLeft size={16} />
                Previous
              </button>

              <small>
                Page {query.page} of {
                  Math.max(1, pagination.totalPages)
                }
              </small>

              <button
                type="button"
                className="product-button product-button-secondary"
                disabled={
                  query.page >= pagination.totalPages ||
                  query.page >= 10000
                }
                onClick={() =>
                  changeQuery({ page: query.page + 1 })
                }
              >
                Next
                <ChevronRight size={16} />
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
