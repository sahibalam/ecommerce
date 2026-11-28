import { useState, useEffect, useMemo, useRef } from "react";
import { Plus, Pencil, Trash2, Layers } from "lucide-react";

import service from "../../services/variantInventoryService.js";

import {
  createVersionedInventoryService
} from "../../services/versionedInventoryService.js";

import {
  createVariantForm,
  buildVariantPayload,
  MAX_VARIANTS,
  MAX_VARIANT_OPTIONS
} from "../../utils/variantForm.js";

import {
  getInventoryError
} from "../../utils/inventoryForm.js";

import "./productVariants.css";

const money = value =>
  new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR"
  }).format(value / 100);

export default function ProductVariantManager({
  product,
  versionController,
  disabled = false,
  onBusyChange,
  onDirtyChange,
  onCompleted
}) {
  const id = product._id;

  const api = useMemo(
    () => createVersionedInventoryService(
      service,
      versionController
    ),
    [versionController]
  );

  const [variants, setVariants] = useState([]);
  const [productType, setProductType] = useState(
    product.productType || "simple"
  );

  const [loading, setLoading] = useState(true);
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [form, setForm] = useState(null);
  const [editingId, setEditingId] = useState(null);
  const [reload, setReload] = useState(0);

  const operationRef = useRef(false);

  useEffect(() => {
    const abort = new AbortController();

    async function load() {
      try {
        const result = await api.listVariants(
          id,
          abort.signal
        );

        if (abort.signal.aborted) return;

        if (!Array.isArray(result.items)) {
          throw new Error("Invalid variant response.");
        }

        setVariants(result.items);
        setProductType(result.productType);
        setLoaded(true);

      } catch (error) {
        if (!abort.signal.aborted) {
          setLoaded(false);
          setError(getInventoryError(error));
        }
      } finally {
        if (!abort.signal.aborted) {
          setLoading(false);
        }
      }
    }

    const timer = setTimeout(load, 0);

    return () => {
      clearTimeout(timer);
      abort.abort();
    };
  }, [api, id, reload]);

  const locked =
    disabled ||
    busy ||
    loading ||
    !loaded ||
    !versionController.canMutate();

  const editable =
    !locked && product.status === "draft";

  const canConvert =
    editable &&
    productType === "simple" &&
    !product.publishedAt &&
    (product.stockQuantity ?? 0) === 0 &&
    (product.reservedQuantity ?? 0) === 0 &&
    product.trackInventory === true &&
    product.allowBackorders !== true;

  function retry() {
    setLoading(true);
    setError("");
    setReload(value => value + 1);
  }

  function openForm(item = null) {
    if (!editable || form) return;

    const next = createVariantForm(item);

    if (!item && variants.length) {
      next.options = variants[0].options.map(option => ({
        name: option.name,
        value: ""
      }));
    }

    setEditingId(item?._id ?? null);
    setForm(next);
    setError("");
    setSuccess("");
    onDirtyChange?.(true);
  }

  function closeForm() {
    setForm(null);
    setEditingId(null);
    onDirtyChange?.(false);
  }

  function cancelForm() {
    if (busy) return;

    if (window.confirm("Discard unsaved variant details?")) {
      closeForm();
    }
  }

  function changeField(name, value) {
    setForm(previous => ({
      ...previous,
      [name]: value
    }));
  }

  function changeOption(index, field, value) {
    setForm(previous => ({
      ...previous,
      options: previous.options.map((option, i) =>
        i === index
          ? { ...option, [field]: value }
          : option
      )
    }));
  }

  async function mutate(operation, message) {
    if (operationRef.current || !editable) return;

    operationRef.current = true;
    setBusy(true);
    onBusyChange?.(true);
    setError("");
    setSuccess("");

    try {
      const result = await operation();

      closeForm();
      setSuccess(message);
      setLoaded(false);
      setLoading(true);
      setReload(value => value + 1);

      onCompleted?.(result);

    } catch (error) {
      setError(getInventoryError(error));

    } finally {
      operationRef.current = false;
      setBusy(false);
      onBusyChange?.(false);
    }
  }

  function convert() {
    if (!canConvert || form) return;

    if (!window.confirm(
      "Convert this draft to a variable product? " +
      "Conversion cannot currently be reversed."
    )) return;

    void mutate(
      () => api.convertToVariable(id),
      "Product converted successfully."
    );
  }

  function submit(event) {
    event.preventDefault();

    if (!form || !editable) return;

    let payload;

    try {
      payload = buildVariantPayload(form, {
        editing: Boolean(editingId)
      });
    } catch (error) {
      setError(error.message);
      return;
    }

    void mutate(
      () => editingId
        ? api.updateVariant(id, editingId, payload)
        : api.createVariant(id, payload),

      editingId
        ? "Variant updated successfully."
        : "Variant created successfully."
    );
  }

  function remove(item) {
    if (
      !editable ||
      form ||
      product.publishedAt ||
      item.stockQuantity !== 0 ||
      item.reservedQuantity !== 0
    ) return;

    if (!window.confirm(
      `Delete variant ${item.sku}?`
    )) return;

    void mutate(
      () => api.deleteVariant(id, item._id),
      "Variant deleted successfully."
    );
  }

  const fields = [
    ["sku", "SKU"],
    ["barcode", "Barcode"],
    ["mrp", "MRP (₹)"],
    ["sellingPrice", "Selling price (₹)"],
    ["costPrice", "Cost price (₹, optional)"],
    ["netQuantity", "Net quantity"],
    ["lowStockThreshold", "Low stock threshold"],
    ["displayOrder", "Display order"]
  ];

  if (!editingId) {
    fields.push(["openingStock", "Opening stock"]);
  }

  return (
    <section className="variant-panel">
      <div className="variant-heading">
        <h2><Layers size={20} /> Product Type</h2>
        <span className="variant-type">
          {productType === "variable"
            ? "Variable Product"
            : "Simple Product"}
        </span>
      </div>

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

      {loading && <p role="status">Loading variants...</p>}

      {!loading && !loaded && (
        <button
          type="button"
          className="variant-button"
          disabled={disabled || busy || !versionController.canMutate()}
          onClick={retry}
        >
          Retry
        </button>
      )}

      {loaded && productType === "simple" && (
        <div className="variant-type-info">
          <p>
            This product has a single SKU, price and stock.
          </p>

          <button
            type="button"
            className="variant-button primary"
            disabled={!canConvert}
            onClick={convert}
          >
            Convert to Variable Product
          </button>

          {!canConvert && (
            <small>
              Conversion requires a never-published draft
              with zero stock, inventory tracking enabled,
              no backorders and no inventory history.
            </small>
          )}
        </div>
      )}

      {loaded && productType === "variable" && (
        <>
          <div className="variant-heading">
            <h3>Variants ({variants.length}/{MAX_VARIANTS})</h3>

            <button
              type="button"
              className="variant-button primary"
              disabled={
                !editable ||
                Boolean(form) ||
                variants.length >= MAX_VARIANTS
              }
              onClick={() => openForm()}
            >
              <Plus size={16} /> Add Variant
            </button>
          </div>

          {product.status !== "draft" && (
            <p className="variant-muted">
              Variant details can only be edited in draft status.
            </p>
          )}

          {!variants.length ? (
            <p className="variant-muted">
              No variants added yet.
            </p>
          ) : (
            <div className="variant-table-wrap">
              <table className="variant-table">
                <thead>
                  <tr>
                    <th>Variant / SKU</th>
                    <th>MRP</th>
                    <th>Selling price</th>
                    <th>Physical</th>
                    <th>Reserved</th>
                    <th>Available</th>
                    <th>Status</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {variants.map(item => (
                    <tr key={item._id}>
                      <td>
                        <strong>
                          {item.options.map(option =>
                            `${option.name}: ${option.value}`
                          ).join(" / ")}
                        </strong>
                        <small>{item.sku}</small>
                      </td>
                      <td>{money(item.mrp)}</td>
                      <td>{money(item.sellingPrice)}</td>
                      <td>{item.stockQuantity}</td>
                      <td>{item.reservedQuantity}</td>
                      <td>
                        {item.stockQuantity - item.reservedQuantity}
                      </td>
                      <td>
                        <span className={
                          item.isActive
                            ? "variant-active"
                            : "variant-muted"
                        }>
                          {item.isActive ? "Active" : "Inactive"}
                        </span>
                      </td>
                      <td>
                        <div className="variant-actions">
                          <button
                            type="button"
                            className="variant-button"
                            aria-label={`Edit ${item.sku}`}
                            disabled={!editable || Boolean(form)}
                            onClick={() => openForm(item)}
                          >
                            <Pencil size={15} />
                          </button>
                          <button
                            type="button"
                            className="variant-button danger"
                            aria-label={`Delete ${item.sku}`}
                            disabled={
                              !editable ||
                              Boolean(form) ||
                              Boolean(product.publishedAt) ||
                              item.stockQuantity !== 0 ||
                              item.reservedQuantity !== 0
                            }
                            onClick={() => remove(item)}
                          >
                            <Trash2 size={15} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}

      {form && (
        <form className="variant-form" onSubmit={submit}>
          <h3>{editingId ? "Edit Variant" : "Add Variant"}</h3>

          <fieldset disabled={!editable}>
            <legend>Variant options</legend>

            {form.options.map((option, index) => (
              <div className="variant-option" key={index}>
                <label>
                  Option name
                  <input
                    value={option.name}
                    maxLength={50}
                    required
                    readOnly={variants.length > 0}
                    onChange={event => changeOption(
                      index, "name", event.target.value
                    )}
                    placeholder="Size, Shade, Pack"
                  />
                </label>

                <label>
                  Option value
                  <input
                    value={option.value}
                    maxLength={100}
                    required
                    onChange={event => changeOption(
                      index, "value", event.target.value
                    )}
                    placeholder="30 ml"
                  />
                </label>

                <button
                  type="button"
                  className="variant-button danger"
                  disabled={
                    form.options.length === 1 ||
                    variants.length > 0
                  }
                  onClick={() => changeField(
                    "options",
                    form.options.filter((_, i) => i !== index)
                  )}
                >
                  Remove
                </button>
              </div>
            ))}

            <button
              type="button"
              className="variant-button"
              disabled={
                form.options.length >= MAX_VARIANT_OPTIONS ||
                variants.length > 0
              }
              onClick={() => changeField("options", [
                ...form.options,
                { name: "", value: "" }
              ])}
            >
              <Plus size={15} /> Add Option
            </button>
          </fieldset>

          <fieldset disabled={!editable}>
            <legend>Pricing and product information</legend>

            <div className="variant-form-grid">
              {fields.map(([name, label]) => (
                <label key={name}>
                  {label}
                  <input
                    value={form[name]}
                    onChange={event => changeField(
                      name, event.target.value
                    )}
                    inputMode={
                      ["mrp", "sellingPrice", "costPrice"]
                        .includes(name)
                        ? "decimal"
                        : "text"
                    }
                    required={[
                      "sku", "mrp", "sellingPrice",
                      "openingStock", "lowStockThreshold",
                      "displayOrder"
                    ].includes(name)}
                  />
                </label>
              ))}

              <label>
                Variant image
                <select
                  value={form.imageId}
                  onChange={event => changeField(
                    "imageId", event.target.value
                  )}
                >
                  <option value="">Use product image</option>
                  {(product.images || []).map((image, index) => (
                    <option key={image._id} value={image._id}>
                      {image.altText || `Product image ${index + 1}`}
                    </option>
                  ))}
                </select>
              </label>

              <label className="variant-checkbox">
                <input
                  type="checkbox"
                  checked={form.isActive}
                  onChange={event => changeField(
                    "isActive", event.target.checked
                  )}
                />
                Active variant
              </label>
            </div>
          </fieldset>

          {editingId && (
            <p className="variant-muted">
              Stock quantity is managed through Inventory.
            </p>
          )}

          <div className="variant-actions">
            <button
              type="button"
              className="variant-button"
              disabled={busy}
              onClick={cancelForm}
            >
              Cancel
            </button>

            <button
              type="submit"
              className="variant-button primary"
              disabled={!editable}
            >
              {busy ? "Saving..." : "Save Variant"}
            </button>
          </div>
        </form>
      )}
    </section>
  );
}
