import {
  useCallback,
  useMemo,
  useRef,
  useState
} from "react";

import {
  Link,
  useNavigate,
  useParams,
  useSearchParams
} from "react-router-dom";

import catalogService from "../services/catalogService";
import useCatalogQuery from "../hooks/useCatalogQuery";
import ProductCard from "../components/product/ProductCard";
import ShopFilters from "../components/shop/ShopFilters";

import {
  LoadingState,
  ErrorState,
  EmptyState
} from "../components/common/AsyncState";

import {
  SORT_OPTIONS,
  readShopFilters,
  buildProductQuery,
  buildShopParams,
  getActiveFilters,
  removeShopFilter,
  validSlug
} from "../utils/shopFilters";

import { loadCatalogOptions } from "../utils/shopCatalog";

function ShopSearch({ value, onSearch }) {
  const [search, setSearch] = useState(value);

  return (
    <form
      className="shop-search-form"
      role="search"
      onSubmit={event => {
        event.preventDefault();
        onSearch(search.trim().slice(0, 100));
      }}
    >
      <input
        type="search"
        aria-label="Search shop products"
        placeholder="Search beauty products..."
        maxLength={100}
        value={search}
        onChange={event => setSearch(event.target.value)}
      />
      <button className="button" type="submit">Search</button>
    </form>
  );
}

export default function ProductsPage({ type = "all" }) {
  const { slug } = useParams();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const dialogRef = useRef(null);
  const filterButtonRef = useRef(null);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [filterRevision, setFilterRevision] = useState(0);

  const filters = useMemo(
    () => readShopFilters(searchParams, type, slug),
    [searchParams, type, slug]
  );

  const invalidRoute =
    (type === "category" || type === "collection") &&
    !validSlug(slug);

  const loader = useCallback(signal => {
    if (invalidRoute) return Promise.resolve(null);

    return catalogService.getProducts(
      buildProductQuery(filters),
      signal
    );
  }, [filters, invalidRoute]);

  const catalogLoader = useCallback(async signal => {
    const [categories, collections] = await Promise.all([
      loadCatalogOptions(catalogService.getCategories, signal),
      loadCatalogOptions(catalogService.getCollections, signal)
    ]);

    return { categories, collections };
  }, []);

  const products = useCatalogQuery(loader);
  const catalog = useCatalogQuery(catalogLoader);

  const categories = catalog.data?.categories || [];
  const collections = catalog.data?.collections || [];

  const active = getActiveFilters(filters, categories, collections);

  const filterKey = `${buildShopParams(filters)}:${filterRevision}`;

  function closeMobile() {
    dialogRef.current?.close();
  }

  function openMobile() {
    if (dialogRef.current && !dialogRef.current.open) {
      dialogRef.current.showModal();
      setMobileOpen(true);
    }
  }

  function changeFilters(next) {
    const params = buildShopParams(next);
    const query = params.toString();

    setFilterRevision(value => value + 1);
    navigate(`/products${query ? `?${query}` : ""}`);
  }

  function clearFilters() {
    setFilterRevision(value => value + 1);
    navigate("/products");
    closeMobile();
  }

  function changePage(page) {
    changeFilters({ ...filters, page });
    window.scrollTo({ top: 0, behavior: "instant" });
  }

  const filterProps = {
    filters,
    categories,
    collections,
    catalogLoading: catalog.loading,
    catalogError: catalog.error,
    onCatalogRetry: catalog.retry,
    onChange: changeFilters,
    onClear: clearFilters
  };

  const category = categories.find(item => item.slug === filters.category);
  const collection = collections.find(item => item.slug === filters.collection);

  const title = filters.search
    ? `Search results for "${filters.search}"`
    : category?.name || collection?.name ||
      (filters.category || filters.collection).replaceAll("-", " ") ||
      "Shop our collection";

  const data = products.data;

  if (invalidRoute) {
    return (
      <section className="section">
        <EmptyState
          title="Collection or category not found"
          message="Explore our complete product range."
        />
        <Link className="button" to="/products">Shop all products</Link>
      </section>
    );
  }

  return (
    <section className="shop-page">
      <nav className="shop-breadcrumb" aria-label="Breadcrumb">
        <Link to="/">Home</Link>
        <span aria-hidden="true">/</span>
        <Link to="/products">Shop</Link>
        {(filters.category || filters.collection || filters.search) && (
          <>
            <span aria-hidden="true">/</span>
            <span aria-current="page">{title}</span>
          </>
        )}
      </nav>

      <div className="shop-banner">
        <span className="section-eyebrow">DISCOVER YOUR BEAUTY ESSENTIALS</span>
        <h1>{title}</h1>
        <p>{category?.description || collection?.description ||
          "Find your favourites and explore our beauty collection."}</p>
      </div>

      <div className="shop-layout">
        <aside className="shop-desktop-filters" aria-label="Product filters">
          <ShopFilters key={filterKey} {...filterProps} />
        </aside>

        <div className="shop-results">
          <ShopSearch
            key={filters.search}
            value={filters.search}
            onSearch={search => changeFilters({ ...filters, search, page: 1 })}
          />

          <div className="shop-toolbar">
            <button
              ref={filterButtonRef}
              type="button"
              className="shop-mobile-filter-button"
              onClick={openMobile}
              aria-haspopup="dialog"
              aria-expanded={mobileOpen}
            >
              Filters {active.length > 0 && `(${active.length})`}
            </button>

            <p className="shop-result-count" aria-live="polite">
              {data
                ? `${data.pagination.total} ${data.pagination.total === 1 ? "product" : "products"}`
                : products.loading ? "Loading products..." : ""}
            </p>

            <label className="shop-sort">
              <span>Sort by</span>
              <select
                value={filters.sort}
                onChange={event => changeFilters({
                  ...filters,
                  sort: event.target.value,
                  page: 1
                })}
              >
                {SORT_OPTIONS.map(option => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </label>
          </div>

          {active.length > 0 && (
            <div className="shop-active-filters" aria-label="Applied filters">
              {active.map(item => (
                <button
                  key={item.key}
                  type="button"
                  className="shop-filter-chip"
                  aria-label={`Remove ${item.label} filter`}
                  onClick={() => changeFilters(removeShopFilter(filters, item.key))}
                >
                  {item.label} <span aria-hidden="true">×</span>
                </button>
              ))}

              <button type="button" className="shop-text-button" onClick={clearFilters}>
                Clear all
              </button>
            </div>
          )}

          {products.loading && <LoadingState />}

          {products.error && (
            <ErrorState message={products.error} onRetry={products.retry} />
          )}

          {data && (
            <>
              {data.items.length > 0 ? (
                <div className="product-grid shop-product-grid">
                  {data.items.map(product => (
                    <ProductCard key={product.id} product={product} />
                  ))}
                </div>
              ) : (
                <div className="shop-empty-results">
                  <EmptyState
                    title="No matching products"
                    message="Try another search or adjust your filters."
                  />

                  {active.length > 0 && (
                    <button className="button" onClick={clearFilters}>
                      Clear filters
                    </button>
                  )}

                  {filters.page > 1 && (
                    <button className="button" onClick={() => changePage(1)}>
                      Return to first page
                    </button>
                  )}
                </div>
              )}

              {(data.pagination.totalPages > 1 || filters.page > 1) && (
                <nav className="pagination shop-pagination" aria-label="Product pages">
                  <button
                    disabled={filters.page <= 1}
                    onClick={() => changePage(filters.page - 1)}
                  >
                    Previous
                  </button>

                  <span>
                    Page {filters.page} of {Math.max(1, data.pagination.totalPages)}
                  </span>

                  <button
                    disabled={filters.page >= data.pagination.totalPages || filters.page >= 1000}
                    onClick={() => changePage(filters.page + 1)}
                  >
                    Next
                  </button>
                </nav>
              )}
            </>
          )}
        </div>
      </div>

      <dialog
        ref={dialogRef}
        className="shop-mobile-dialog"
        aria-label="Product filters"
        onClose={() => {
          setMobileOpen(false);
          filterButtonRef.current?.focus();
        }}
      >
        <div className="shop-drawer-heading">
          <strong>Refine your search</strong>
          <button type="button" onClick={closeMobile} aria-label="Close filters">
            ×
          </button>
        </div>

        {mobileOpen && (
          <ShopFilters
            key={filterKey}
            {...filterProps}
            onApply={closeMobile}
          />
        )}
      </dialog>
    </section>
  );
}
