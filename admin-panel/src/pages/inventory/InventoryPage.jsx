import {
  useState,
  useEffect,
  useMemo,
  useRef
} from "react";

import { Link } from "react-router-dom";

import {
  Package,
  RefreshCw,
  Search,
  History,
  AlertTriangle
} from "lucide-react";

import { listProducts } from "../../services/productService";
import service from "../../services/variantInventoryService";

import {
  createVersionedInventoryService
} from "../../services/versionedInventoryService";

import useProductVersion from "../../hooks/useProductVersion";

import useProductNavigationGuard from
  "../../hooks/useProductNavigationGuard";

import ProductNavigationDialog from
  "../../components/products/ProductNavigationDialog";

import {
  ADJUSTMENT_TYPES,
  createInventoryForm,
  buildAdjustmentPayload,
  previewAdjustment,
  getInventoryError
} from "../../utils/inventoryForm";

import "../../components/products/productVariants.css";
import "../../styles/inventory.css";

function StockStatus({ item }) {
  if (!item.trackInventory) {
    return <span className="inventory-status neutral">
      Not tracked
    </span>;
  }

  if (item.isOutOfStock) {
    return <span className="inventory-status danger">
      Out of stock
    </span>;
  }

  if (item.isLowStock) {
    return <span className="inventory-status warning">
      Low stock
    </span>;
  }

  return <span className="inventory-status success">
    In stock
  </span>;
}

function StockCards({ summary }) {
  const cards = [
    ["Physical stock", summary.stockQuantity],
    ["Reserved stock", summary.reservedQuantity],
    ["Available stock", summary.availableQuantity],
    [
      summary.productType === "variable"
        ? "Low-stock variants"
        : "Stock status",

      summary.productType === "variable"
        ? summary.lowStockVariantCount
        : <StockStatus item={summary} />
    ]
  ];

  return (
    <div className="inventory-metrics">
      {cards.map(([label, value]) => (
        <div className="inventory-metric" key={label}>
          <span>{label}</span>
          <strong>{value}</strong>
        </div>
      ))}
    </div>
  );
}

function MovementHistory({ id, revision }) {
  const [page, setPage] = useState(1);
  const [result, setResult] = useState(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const abort = new AbortController();

    const timer = setTimeout(async () => {
      setLoading(true);
      setError("");

      try {
        const data = await service.listMovements(
          id,
          { page, limit: 20 },
          abort.signal
        );

        if (abort.signal.aborted) return;

        if (
          !Array.isArray(data.items) ||
          !data.pagination
        ) {
          throw new Error("Invalid movement response.");
        }

        setResult(data);

      } catch (error) {
        if (!abort.signal.aborted) {
          setError(getInventoryError(error));
        }
      } finally {
        if (!abort.signal.aborted) {
          setLoading(false);
        }
      }
    }, 0);

    return () => {
      clearTimeout(timer);
      abort.abort();
    };
  }, [id, page, revision]);

  return (
    <section className="variant-panel">
      <div className="variant-heading">
        <h2><History size={20} /> Movement History</h2>
      </div>

      {loading ? (
        <p role="status">Loading movements...</p>
      ) : error ? (
        <p className="variant-error" role="alert">{error}</p>
      ) : !result?.items.length ? (
        <p className="variant-muted">
          No inventory movements recorded yet.
          Existing stock may predate the inventory ledger.
        </p>
      ) : (
        <>
          <div className="variant-table-wrap">
            <table className="variant-table">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>SKU</th>
                  <th>Type</th>
                  <th>Stock before</th>
                  <th>Change</th>
                  <th>Stock after</th>
                  <th>Reserved before</th>
                  <th>Reserved after</th>
                  <th>Reason</th>
                </tr>
              </thead>

              <tbody>
                {result.items.map(item => {
                  const delta =
                    item.stockAfter - item.stockBefore;

                  return (
                    <tr key={item._id}>
                      <td>
                        {new Date(item.createdAt)
                          .toLocaleString("en-IN")}
                      </td>
                      <td>{item.sku}</td>
                      <td className="inventory-capitalize">
                        {item.type}
                      </td>
                      <td>{item.stockBefore}</td>
                      <td className={
                        delta > 0
                          ? "inventory-positive"
                          : delta < 0
                          ? "inventory-negative"
                          : ""
                      }>
                        {delta > 0 ? `+${delta}` : delta}
                      </td>
                      <td>{item.stockAfter}</td>
                      <td>{item.reservedBefore}</td>
                      <td>{item.reservedAfter}</td>
                      <td>{item.reason}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="inventory-pagination">
            <button
              type="button"
              className="variant-button"
              disabled={page <= 1}
              onClick={() => setPage(value => value - 1)}
            >
              Previous
            </button>

            <span>
              Page {page} of {
                Math.max(1, result.pagination.totalPages)
              }
            </span>

            <button
              type="button"
              className="variant-button"
              disabled={
                page >= result.pagination.totalPages ||
                page >= 10000
              }
              onClick={() => setPage(value => value + 1)}
            >
              Next
            </button>
          </div>
        </>
      )}
    </section>
  );
}

function InventoryWorkspace({
  product,
  initialSummary,
  onReload,
  onBusyChange,
  onDirtyChange,
  onBlockedChange
}) {
  const [summary, setSummary] = useState(initialSummary);
  const [form, setForm] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [revision, setRevision] = useState(0);
  const operationRef = useRef(false);

  const version = useProductVersion(
    initialSummary.productVersion
  );

  const api = useMemo(
    () => createVersionedInventoryService(
      service,
      version.controller
    ),
    [version.controller]
  );

  const blocked = version.blocked;

  useEffect(() => {
    onBlockedChange(blocked);
  }, [blocked, onBlockedChange]);

  const canAdjust =
    !blocked &&
    !busy &&
    summary.trackInventory &&
    summary.status !== "archived";

  const target = form
    ? summary.productType === "variable"
      ? summary.variants.find(
          item => item.variantId === form.variantId
        )
      : summary
    : null;

  let preview = null;
  let previewError = "";

  if (form && target) {
    try {
      preview = previewAdjustment(form, target);
    } catch (error) {
      previewError = error.message;
    }
  }

  function openAdjustment(variantId = null) {
    if (!canAdjust || form) return;

    setForm(createInventoryForm(variantId));
    setError("");
    setSuccess("");
    onDirtyChange(true);
  }

  function closeAdjustment() {
    setForm(null);
    onDirtyChange(false);
  }

  function change(name, value) {
    setForm(previous => ({
      ...previous,
      [name]: value
    }));
  }

  async function submit(event) {
    event.preventDefault();

    if (
      !canAdjust ||
      !form ||
      !target ||
      !preview ||
      operationRef.current
    ) return;

    let payload;

    try {
      payload = buildAdjustmentPayload(form);
    } catch (error) {
      setError(error.message);
      return;
    }

    if (!window.confirm(
      `Apply adjustment to ${target.sku}? ` +
      `Physical stock: ${preview.stockBefore} ` +
      `to ${preview.stockAfter}.`
    )) return;

    operationRef.current = true;
    setBusy(true);
    onBusyChange(true);
    setError("");
    setSuccess("");

    let committed = false;

    try {
      await api.adjustInventory(product._id, payload);
      committed = true;

      closeAdjustment();

      const latest = await api.getInventory(product._id);

      if (
        !Array.isArray(latest.variants) ||
        latest.productId !== product._id
      ) {
        throw new Error("Invalid inventory response.");
      }

      setSummary(latest);
      setRevision(value => value + 1);
      setSuccess("Stock adjustment completed successfully.");

    } catch (error) {
      if (committed) {
        version.controller.markUncertain();

        setError(
          "Adjustment was accepted, but stock refresh failed. " +
          "Reload and verify the movement history."
        );
      } else {
        setError(getInventoryError(error));
      }
    } finally {
      operationRef.current = false;
      setBusy(false);
      onBusyChange(false);
    }
  }

  return (
    <>
      <section className="variant-panel">
        <div className="variant-heading">
          <div>
            <h2><Package size={20} /> {product.name}</h2>
            <p className="variant-muted">
              {product.sku} · {summary.productType} · {
                summary.status
              }
            </p>
          </div>

          <div className="variant-actions">
            <Link
              className="variant-button"
              to={`/products/${product._id}`}
            >
              Product Details
            </Link>

            <button
              type="button"
              className="variant-button"
              disabled={busy}
              onClick={onReload}
            >
              <RefreshCw size={15} /> Reload
            </button>
          </div>
        </div>

        {blocked && (
          <div className="variant-error" role="alert">
            <AlertTriangle size={16} /> Reload inventory
            before making further adjustments.
          </div>
        )}

        {error && (
          <div className="variant-error" role="alert">
            {error}
          </div>
        )}

        {success && (
          <div className="variant-success" role="status">
            {success}
          </div>
        )}

        <StockCards summary={summary} />

        {!summary.trackInventory && (
          <p className="variant-muted">
            Inventory tracking is disabled for this product.
          </p>
        )}

        {summary.productType === "variable" && (
          <>
            <p className="variant-muted">
              Totals include inactive variants.
              Active variant available stock: {
                summary.activeAvailableQuantity
              }
            </p>

            <div className="variant-table-wrap">
              <table className="variant-table">
                <thead>
                  <tr>
                    <th>Variant / SKU</th>
                    <th>Physical</th>
                    <th>Reserved</th>
                    <th>Available</th>
                    <th>Threshold</th>
                    <th>Status</th>
                    <th>Action</th>
                  </tr>
                </thead>

                <tbody>
                  {summary.variants.map(item => (
                    <tr key={item.variantId}>
                      <td>
                        <strong>
                          {item.options.map(option =>
                            `${option.name}: ${option.value}`
                          ).join(" / ")}
                        </strong>
                        <small>{item.sku}</small>
                        {!item.isActive && (
                          <small>Inactive variant</small>
                        )}
                      </td>

                      <td>{item.stockQuantity}</td>
                      <td>{item.reservedQuantity}</td>
                      <td>{item.availableQuantity}</td>
                      <td>{item.lowStockThreshold}</td>
                      <td><StockStatus item={item} /></td>
                      <td>
                        <button
                          type="button"
                          className="variant-button"
                          disabled={!canAdjust || Boolean(form)}
                          onClick={() =>
                            openAdjustment(item.variantId)
                          }
                        >
                          Adjust Stock
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>

              {!summary.variants.length && (
                <p>No variants available.</p>
              )}
            </div>
          </>
        )}

        {summary.productType === "simple" && (
          <div className="variant-heading">
            <span className="variant-muted">
              Low stock threshold: {
                summary.lowStockThreshold
              }
            </span>

            <button
              type="button"
              className="variant-button primary"
              disabled={!canAdjust || Boolean(form)}
              onClick={() => openAdjustment()}
            >
              Adjust Stock
            </button>
          </div>
        )}

        {form && target && (
          <form className="variant-form" onSubmit={submit}>
            <h3>Stock Adjustment — {target.sku}</h3>

            <fieldset disabled={!canAdjust}>
              <legend>Adjustment details</legend>

              <div className="variant-form-grid">
                <label>
                  Adjustment type

                  <select
                    value={form.type}
                    onChange={event => {
                      change("type", event.target.value);
                      change("quantity", "");
                    }}
                  >
                    {ADJUSTMENT_TYPES.map(item => (
                      <option
                        key={item.value}
                        value={item.value}
                      >
                        {item.label}
                      </option>
                    ))}
                  </select>
                </label>

                <label>
                  Quantity change

                  <input
                    value={form.quantity}
                    onChange={event =>
                      change("quantity", event.target.value)
                    }
                    placeholder={
                      ["damage", "expiry"].includes(form.type)
                        ? "-5"
                        : "10"
                    }
                    required
                  />
                </label>
              </div>

              <small className="variant-muted">
                Use positive quantities to add stock and
                negative quantities to remove stock.
                Reserved units cannot be removed.
              </small>

              <label>
                Reason

                <textarea
                  value={form.reason}
                  onChange={event =>
                    change("reason", event.target.value)
                  }
                  minLength={3}
                  maxLength={500}
                  rows={3}
                  required
                  placeholder="Explain why stock is changing"
                />
              </label>
            </fieldset>

            {preview ? (
              <div className="inventory-preview">
                <div>
                  <span>Physical stock</span>
                  <strong>
                    {preview.stockBefore} → {
                      preview.stockAfter
                    }
                  </strong>
                </div>

                <div>
                  <span>Reserved stock</span>
                  <strong>{preview.reservedQuantity}</strong>
                </div>

                <div>
                  <span>Available stock</span>
                  <strong>
                    {preview.availableBefore} → {
                      preview.availableAfter
                    }
                  </strong>
                </div>
              </div>
            ) : form.quantity && form.reason && (
              <p className="variant-error">
                {previewError}
              </p>
            )}

            <div className="variant-actions">
              <button
                type="button"
                className="variant-button"
                disabled={busy}
                onClick={() => {
                  if (window.confirm(
                    "Discard this adjustment?"
                  )) closeAdjustment();
                }}
              >
                Cancel
              </button>

              <button
                type="submit"
                className="variant-button primary"
                disabled={!canAdjust || !preview}
              >
                {busy ? "Applying..." : "Apply Adjustment"}
              </button>
            </div>
          </form>
        )}
      </section>

      <MovementHistory
        id={product._id}
        revision={revision}
      />
    </>
  );
}

export default function InventoryPage() {
  const [products, setProducts] = useState([]);
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);
  const [pagination, setPagination] = useState(null);
  const [listLoading, setListLoading] = useState(true);
  const [listError, setListError] = useState("");
  const [listRevision, setListRevision] = useState(0);

  const [selected, setSelected] = useState(null);
  const [summary, setSummary] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [revision, setRevision] = useState(0);

  const [busy, setBusy] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [blocked, setBlocked] = useState(false);

  const guard = useProductNavigationGuard({
    dirty,
    busy,
    uncertain: blocked
  });

  useEffect(() => {
    const abort = new AbortController();

    const timer = setTimeout(async () => {
      setListLoading(true);
      setListError("");

      try {
        const data = await listProducts({
          page,
          limit: 20,
          search: query,
          status: "all",
          sortBy: "name",
          sortOrder: "asc"
        }, abort.signal);

        if (abort.signal.aborted) return;

        if (
          !Array.isArray(data.items) ||
          !data.pagination
        ) {
          throw new Error("Invalid product list.");
        }

        setProducts(data.items);
        setPagination(data.pagination);

      } catch (error) {
        if (!abort.signal.aborted) {
          setListError(getInventoryError(error));
        }
      } finally {
        if (!abort.signal.aborted) {
          setListLoading(false);
        }
      }
    }, 0);

    return () => {
      clearTimeout(timer);
      abort.abort();
    };
  }, [page, query, listRevision]);

  useEffect(() => {
    if (!selected) return;

    const abort = new AbortController();

    const timer = setTimeout(async () => {
      setLoading(true);
      setError("");

      try {
        const data = await service.getInventory(
          selected._id,
          abort.signal
        );

        if (abort.signal.aborted) return;

        if (
          data.productId !== selected._id ||
          !Array.isArray(data.variants) ||
          !["simple", "variable"].includes(data.productType) ||
          !Number.isSafeInteger(data.productVersion) ||
          data.productVersion < 0
        ) {
          throw new Error("Invalid inventory response.");
        }

        setSummary(data);

      } catch (error) {
        if (!abort.signal.aborted) {
          setError(getInventoryError(error));
        }
      } finally {
        if (!abort.signal.aborted) {
          setLoading(false);
        }
      }
    }, 0);

    return () => {
      clearTimeout(timer);
      abort.abort();
    };
  }, [selected, revision]);

  function mayLeave() {
    if (busy) return false;

    if (blocked || dirty) {
      return window.confirm(
        "Discard unsaved adjustment details or reload " +
        "unverified inventory? Check movement history " +
        "before repeating an adjustment."
      );
    }

    return true;
  }

  function selectProduct(product) {
    if (!mayLeave()) return;

    setDirty(false);
    setBlocked(false);
    setSummary(null);
    setError("");
    setLoading(true);
    setSelected(product);
    setRevision(value => value + 1);
  }

  function reload() {
    if (selected) selectProduct(selected);
  }

  return (
    <div className="inventory-page">
      <div className="page-heading">
        <div>
          <h1>Inventory Management</h1>
          <p>
            Manage physical, reserved and available stock.
          </p>
        </div>
      </div>

      <section className="variant-panel">
        <div className="variant-heading">
          <h2><Package size={20} /> Select Product</h2>
        </div>

        <form
          className="inventory-search"
          onSubmit={event => {
            event.preventDefault();
            setPage(1);
            setQuery(search.trim());
            setListRevision(value => value + 1);
          }}
        >
          <input
            aria-label="Search products"
            placeholder="Search product name or SKU"
            value={search}
            maxLength={100}
            onChange={event =>
              setSearch(event.target.value)
            }
          />

          <button
            className="variant-button primary"
            type="submit"
            disabled={listLoading}
          >
            <Search size={16} /> Search
          </button>
        </form>

        {listLoading ? (
          <p role="status">Loading products...</p>
        ) : listError ? (
          <>
            <p className="variant-error">{listError}</p>
            <button
              type="button"
              className="variant-button"
              onClick={() =>
                setListRevision(value => value + 1)
              }
            >
              Retry
            </button>
          </>
        ) : (
          <>
            <div className="variant-table-wrap">
              <table className="variant-table">
                <thead>
                  <tr>
                    <th>Product</th>
                    <th>SKU</th>
                    <th>Type</th>
                    <th>Status</th>
                    <th>Action</th>
                  </tr>
                </thead>

                <tbody>
                  {products.map(product => (
                    <tr key={product._id}>
                      <td><strong>{product.name}</strong></td>
                      <td>{product.sku}</td>
                      <td className="inventory-capitalize">
                        {product.productType || "simple"}
                      </td>
                      <td className="inventory-capitalize">
                        {product.status}
                      </td>
                      <td>
                        <button
                          type="button"
                          className={
                            selected?._id === product._id
                              ? "variant-button primary"
                              : "variant-button"
                          }
                          disabled={busy}
                          onClick={() => selectProduct(product)}
                        >
                          {selected?._id === product._id
                            ? "Selected"
                            : "Manage Stock"}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {!products.length && (
              <p>No products found.</p>
            )}

            {pagination && (
              <div className="inventory-pagination">
                <button
                  type="button"
                  className="variant-button"
                  disabled={page <= 1}
                  onClick={() => setPage(value => value - 1)}
                >
                  Previous
                </button>

                <span>
                  Page {page} of {
                    Math.max(1, pagination.totalPages)
                  }
                </span>

                <button
                  type="button"
                  className="variant-button"
                  disabled={
                    page >= pagination.totalPages ||
                    page >= 10000
                  }
                  onClick={() => setPage(value => value + 1)}
                >
                  Next
                </button>
              </div>
            )}
          </>
        )}
      </section>

      {loading ? (
        <section className="variant-panel" role="status">
          Loading inventory...
        </section>
      ) : error ? (
        <section className="variant-panel">
          <p className="variant-error" role="alert">{error}</p>

          <button
            type="button"
            className="variant-button"
            onClick={reload}
          >
            Retry
          </button>
        </section>
      ) : selected && summary ? (
        <InventoryWorkspace
          key={`${selected._id}:${revision}`}
          product={selected}
          initialSummary={summary}
          onReload={reload}
          onBusyChange={setBusy}
          onDirtyChange={setDirty}
          onBlockedChange={setBlocked}
        />
      ) : (
        <section className="variant-panel">
          <p className="variant-muted">
            Select a product to view stock and movement history.
          </p>
        </section>
      )}

      <ProductNavigationDialog
        blocker={guard.blocker}
        busy={busy}
        uncertain={blocked}
        independentDirty={dirty}
        canSave={false}
      />
    </div>
  );
}
