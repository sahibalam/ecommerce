import { useEffect, useMemo, useState } from "react";

import { Filter, RefreshCw, X } from "lucide-react";

import { listCatalog } from "../../services/catalogService";

import {
  loadAllCatalogItems,
  buildCategoryOptions
} from "../../utils/productCatalog";

import {
  PRODUCT_SORT_OPTIONS,
  parseProductSort,
  hasProductFilters
} from "../../utils/productListFilters";

export default function ProductListFilters({
  query,
  disabled,
  onChange,
  onReset
}) {
  const [categories, setCategories] = useState([]);
  const [collections, setCollections] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [reload, setReload] = useState(0);

  useEffect(() => {
    const controller = new AbortController();

    async function load() {
      setLoading(true);
      setError("");

      try {
        const [categoryItems, collectionItems] =
          await Promise.all([
            loadAllCatalogItems(
              listCatalog,
              "categories",
              controller.signal
            ),
            loadAllCatalogItems(
              listCatalog,
              "collections",
              controller.signal
            )
          ]);

        if (controller.signal.aborted) return;

        setCategories(categoryItems);
        setCollections(collectionItems);

      } catch {
        if (!controller.signal.aborted) {
          setError(
            "Unable to load category and collection filters."
          );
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
  }, [reload]);

  const categoryOptions = useMemo(
    () => buildCategoryOptions(categories),
    [categories]
  );

  function change(values) {
    onChange({
      ...values,
      page: 1
    });
  }

  return (
    <div className="product-advanced-filters">
      <div className="product-filter-heading">
        <strong>
          <Filter size={16} />
          Advanced Filters
        </strong>

        <button
          type="button"
          className="product-button product-button-secondary"
          disabled={disabled || !hasProductFilters(query)}
          onClick={onReset}
        >
          <X size={15} />
          Reset Filters
        </button>
      </div>

      <div className="product-filter-grid">
        <label>
          Category
          <select
            value={query.categoryId || ""}
            disabled={disabled || loading || Boolean(error)}
            onChange={event =>
              change({ categoryId: event.target.value })
            }
          >
            <option value="">All categories</option>

            {categoryOptions.map(option => (
              <option
                key={option.value}
                value={option.value}
              >
                {option.label}
              </option>
            ))}
          </select>
        </label>

        <label>
          Collection
          <select
            value={query.collectionId || ""}
            disabled={disabled || loading || Boolean(error)}
            onChange={event =>
              change({ collectionId: event.target.value })
            }
          >
            <option value="">All collections</option>

            {collections.map(collection => (
              <option
                key={collection._id}
                value={collection._id}
              >
                {collection.name}
                {collection.isActive ? "" : " (Inactive)"}
              </option>
            ))}
          </select>
        </label>

        <label>
          Featured products
          <select
            value={query.featured || ""}
            disabled={disabled}
            onChange={event =>
              change({ featured: event.target.value })
            }
          >
            <option value="">All products</option>
            <option value="true">Featured only</option>
            <option value="false">Not featured</option>
          </select>
        </label>

        <label>
          Sort by
          <select
            value={`${query.sortBy}:${query.sortOrder}`}
            disabled={disabled}
            onChange={event =>
              change(parseProductSort(event.target.value))
            }
          >
            {PRODUCT_SORT_OPTIONS.map(option => (
              <option
                key={option.value}
                value={option.value}
              >
                {option.label}
              </option>
            ))}
          </select>
        </label>
      </div>

      {loading && (
        <small role="status" className="product-help">
          Loading catalog filters...
        </small>
      )}

      {error && (
        <div
          role="alert"
          className="product-alert product-alert-error"
        >
          <span>{error}</span>

          <button
            type="button"
            className="product-button product-button-secondary"
            onClick={() => {
              setLoading(true);
              setReload(value => value + 1);
            }}
          >
            <RefreshCw size={15} />
            Retry
          </button>
        </div>
      )}
    </div>
  );
}
