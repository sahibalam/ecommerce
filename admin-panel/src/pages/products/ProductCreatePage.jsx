import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState
} from "react";

import {
  PackagePlus,
  Save,
  RefreshCw,
  CheckCircle
} from "lucide-react";

import {
  ProductField,
  ProductSection,
  ProductCheckbox
} from "../../components/products/ProductFields";

import {
  createProductForm,
  getProductSlug,
  validateProductForm,
  buildProductPayload
} from "../../utils/productForm";

import {
  calculatePricing,
  paiseToRupees
} from "../../utils/productPricing";

import {
  loadAllCatalogItems,
  buildCategoryOptions,
  toggleCollection
} from "../../utils/productCatalog";

import { listCatalog } from "../../services/catalogService";

import {
  createProduct,
  updateProduct
} from "../../services/productService";

import ProductImageManager from "../../components/products/ProductImageManager";

import { Link, useNavigate } from "react-router-dom";

import { productEditPath } from "../../utils/productRouting";

import ProductAdditionalDetails from "../../components/products/ProductAdditionalDetails";

import ProductLifecycle from "../../components/products/ProductLifecycle";

import {
  getPublishingErrors
} from "../../utils/productPublishing";

import {
  listProductImages
} from "../../services/productService";

import {
  createFormSnapshot,
  hasUnsavedChanges
} from "../../utils/productUnsavedChanges";

import useProductNavigationGuard from
  "../../hooks/useProductNavigationGuard";

import ProductNavigationDialog from
  "../../components/products/ProductNavigationDialog";

import {
  canSaveAndLeave,
  hasPendingInputs
} from "../../utils/navigationRegistry";

import useProductVersion from
  "../../hooks/useProductVersion";

import ProductVersionConflict from
  "../../components/products/ProductVersionConflict";

import {
  isValidProductVersion
} from "../../utils/productVersion";

import "../../styles/products.css";

function getSaveError(error) {
  const code = error?.response?.data?.code;

  const messages = {
    PRODUCT_SKU_EXISTS: "This SKU is already in use.",
    PRODUCT_SLUG_EXISTS: "This product slug is already in use.",
    PRODUCT_CATEGORY_NOT_FOUND: "The selected category no longer exists.",
    PRODUCT_COLLECTION_NOT_FOUND: "A selected collection no longer exists.",
    PRODUCT_UPDATE_CONFLICT: "The product has changed. Reload before editing.",
    PRODUCT_UNPUBLISH_REQUIRED: "Unpublish the product before editing.",
    PRODUCT_ARCHIVED: "Archived products cannot be edited.",
    INVALID_PRODUCT_INPUT: "Check the product information and try again."
  };

  return messages[code] ||
    "The product could not be saved. Check your connection.";
}

export default function ProductCreatePage({
  initialProduct = null
}) {
  const navigate = useNavigate();

  const [form, setForm] = useState(() =>
    createProductForm(initialProduct)
  );
  const [savedSnapshot, setSavedSnapshot] = useState(() =>
    createFormSnapshot(createProductForm(initialProduct))
  );

  const [errors, setErrors] = useState({});
  const [categories, setCategories] = useState([]);
  const [collections, setCollections] = useState([]);
  const [catalogLoading, setCatalogLoading] = useState(true);
  const [catalogError, setCatalogError] = useState("");
  const [reload, setReload] = useState(0);

  const [createdProductId, setCreatedProductId] =
    useState(null);

  const productId =
    initialProduct?._id ?? createdProductId;

  const productVersion = useProductVersion(
    isValidProductVersion(initialProduct?.__v)
      ? initialProduct.__v
      : null
  );

  const versionController =
    productVersion.controller;

  const versionUnavailable =
    Boolean(productId) &&
    !isValidProductVersion(productVersion.version);

  const versionBlocked =
    productVersion.blocked ||
    versionUnavailable;
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");
  const [saveMessage, setSaveMessage] = useState("");
  const [uncertainSave, setUncertainSave] = useState(false);

  const [imageBusy, setImageBusy] = useState(false);
  const [lifecycleBusy, setLifecycleBusy] = useState(false);

  const [pendingInputs, setPendingInputs] = useState({});
  const [dirtyImages, setDirtyImages] = useState({});
  const [imageUncertain, setImageUncertain] = useState(false);
  const [lifecycleUncertain, setLifecycleUncertain] = useState(false);

  const mounted = useRef(false);

  useEffect(() => {
    mounted.current = true;

    return () => {
      mounted.current = false;
    };
  }, []);

  const saveLock = useRef(false);

  const handlePendingInput = useCallback((label, value) => {
    setPendingInputs(previous => ({
      ...previous,
      [label]: value
    }));
  }, []);

  const handleImageDirty = useCallback((id, value) => {
    setDirtyImages(previous => {
      if (Boolean(previous[id]) === value) {
        return previous;
      }

      const next = { ...previous };

      if (value) next[id] = true;
      else delete next[id];

      return next;
    });
  }, []);

  const independentDirty =
    hasPendingInputs(pendingInputs) ||
    Object.values(dirtyImages).some(Boolean);

  const operationUncertain =
    uncertainSave ||
    imageUncertain ||
    lifecycleUncertain ||
    versionBlocked;

  const dirty = useMemo(
    () => hasUnsavedChanges(form, savedSnapshot),
    [form, savedSnapshot]
  );

  const operationBusy =
    saving || imageBusy || lifecycleBusy;

  const navigationGuard = useProductNavigationGuard({
    dirty: dirty || independentDirty,
    busy: operationBusy,
    uncertain: operationUncertain
  });

  function reloadLatestProduct() {
    if (operationBusy || saveLock.current) {
      return;
    }

    if (
      !window.confirm(
        "Reload the latest product? Unsaved changes will be discarded."
      )
    ) {
      return;
    }

    if (createdProductId && !initialProduct) {
      const path = productEditPath(createdProductId);

      navigationGuard.allowNextNavigation(path);

      navigate(path, { replace: true });
      return;
    }

    window.location.reload();
  }

  function acceptSavedForm(item) {
    const savedForm = createProductForm(item);

    setSavedSnapshot(createFormSnapshot(savedForm));
    setForm(savedForm);
  }

  useEffect(() => {
    const controller = new AbortController();

    async function load() {
      setCatalogLoading(true);
      setCatalogError("");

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
          setCatalogError(
            "Unable to load categories and collections."
          );
        }
      } finally {
        if (!controller.signal.aborted) {
          setCatalogLoading(false);
        }
      }
    }

    load();

    return () => controller.abort();
  }, [reload]);

  const categoryOptions = useMemo(
    () => buildCategoryOptions(categories),
    [categories]
  );

  const pricing = useMemo(() => {
    try {
      return calculatePricing(form);
    } catch {
      return null;
    }
  }, [form]);

  function change(field, value) {
    setForm(previous => ({
      ...previous,
      [field]: value
    }));

    setErrors(previous => ({
      ...previous,
      [field]: undefined
    }));

    setSaveMessage("");
    setSaveError("");
  }

  function changeTracking(checked) {
    setForm(previous => ({
      ...previous,
      trackInventory: checked,
      allowBackorders: checked
        ? previous.allowBackorders
        : false
    }));

    setSaveMessage("");
  }

  function changeCollection(id, checked) {
    try {
      change(
        "collectionIds",
        toggleCollection(
          form.collectionIds,
          id,
          checked
        )
      );
    } catch (error) {
      setErrors(previous => ({
        ...previous,
        collectionIds: error.message
      }));
    }
  }

  async function saveDraft(event, options = {}) {
    event?.preventDefault();

    const leaveAfterSave = options.leaveAfterSave === true;

    if (
      saveLock.current ||
      lifecycleBusy ||
      imageBusy ||
      catalogLoading ||
      catalogError ||
      operationUncertain
    ) return false;

    if (
      independentDirty &&
      (leaveAfterSave || !productId)
    ) {
      setSaveError(
        "Complete pending beauty details before saving or leaving."
      );

      return false;
    }

    const validation = validateProductForm(form);

    if (
      !categories.some(item =>
        item._id === form.categoryId
      )
    ) {
      validation.categoryId = "Select an existing category.";
    }

    if (
      form.collectionIds.some(id =>
        !collections.some(item => item._id === id)
      )
    ) {
      validation.collectionIds =
        "One or more collections no longer exist.";
    }

    setErrors(validation);

    if (Object.keys(validation).length) {
      setSaveError("Please correct the highlighted fields.");
      return false;
    }

    saveLock.current = true;
    setSaving(true);
    setSaveError("");
    setSaveMessage("");

    let mutationStarted = false;

    try {
      const payload = buildProductPayload(form);

      const expectedVersion = productId
        ? versionController.getExpectedVersion()
        : null;

      mutationStarted = true;

      const item = productId
        ? await updateProduct(
            productId,
            payload,
            expectedVersion
          )
        : await createProduct(payload);

      const editPath = productEditPath(item?._id);

      if (item.status !== "draft") {
        throw new Error("Unexpected saved product status.");
      }

      if (!mounted.current) return false;

      if (!productId) {
        setCreatedProductId(item._id);

        if (
          !versionController.initializeCreatedProduct(
            item.__v
          )
        ) {
          return false;
        }

        acceptSavedForm(item);

        if (!leaveAfterSave) {
          navigationGuard.allowNextNavigation(editPath);
          navigate(editPath, { replace: true });
        }

        return true;
      }

      if (item._id.toLowerCase() !== productId.toLowerCase()) {
        throw new Error("Unexpected saved product ID.");
      }

      if (
        !versionController.acceptMutation(
          expectedVersion,
          item.__v
        )
      ) {
        return false;
      }

      acceptSavedForm(item);
      setSaveMessage("Product draft updated successfully.");
      return true;
    } catch (error) {
      if (versionController.handleError(error)) {
        setSaveError(
          "Product changed. Your unsaved edits have been preserved."
        );

        return false;
      }

      if (
        mutationStarted &&
        productId &&
        (
          !error.response ||
          error.response.status >= 500
        )
      ) {
        versionController.markUncertain();

        setSaveError(
          "The update result is uncertain. Reload and review the product before saving again."
        );

        return false;
      }

      if (
        !productId &&
        (
          !error.response ||
          error.response.status >= 500
        )
      ) {
        setUncertainSave(true);

        setSaveError(
          "The save result is uncertain. Check whether this SKU already exists before creating another product."
        );
      } else {
        setSaveError(getSaveError(error));
      }

      return false;
    } finally {
      saveLock.current = false;
      setSaving(false);
    }
  }

  async function preparePublishing() {
    if (
      !productId ||
      saveLock.current ||
      imageBusy ||
      catalogLoading ||
      catalogError ||
      operationUncertain ||
      independentDirty
    ) return false;

    saveLock.current = true;

    setSaveError("");
    setSaveMessage("");

    let mutationStarted = false;

    try {
      const expectedVersion =
        versionController.getExpectedVersion();

      const result = await listProductImages(productId);

      if (
        !versionController.observeVersion(
          result.productVersion
        )
      ) {
        return false;
      }

      const validation = getPublishingErrors(
        form,
        categories,
        result.images
      );

      if (
        form.collectionIds.some(id =>
          !collections.some(item => item._id === id)
        )
      ) {
        validation.collectionIds =
          "One or more collections no longer exist.";
      }

      setErrors(validation);

      if (Object.keys(validation).length) {
        setSaveError(
          "Publishing requirements: " +
          Object.values(validation).join(" ")
        );

        return false;
      }

      const payload = buildProductPayload(form);

      mutationStarted = true;

      const item = await updateProduct(
        productId,
        payload,
        expectedVersion
      );

      if (
        item?._id?.toLowerCase() !==
          productId.toLowerCase() ||
        item.status !== "draft"
      ) {
        throw new Error("Unexpected saved product.");
      }

      if (
        !versionController.acceptMutation(
          expectedVersion,
          item.__v
        )
      ) {
        return false;
      }

      acceptSavedForm(item);

      setSaveMessage(
        "Latest product information saved as draft."
      );

      return true;

    } catch (error) {
      if (!versionController.handleError(error)) {
        if (
          mutationStarted &&
          (
            !error.response ||
            error.response.status >= 500
          )
        ) {
          versionController.markUncertain();
        }

        setSaveError(getSaveError(error));
      }

      return false;

    } finally {
      saveLock.current = false;
    }
  }

  function field(name, label, options = {}) {
    return (
      <ProductField
        label={label}
        name={name}
        value={form[name]}
        error={errors[name]}
        onChange={event =>
          change(name, event.target.value)
        }
        {...options}
      />
    );
  }

  return (
    <div className="product-create-page">
      <div className="product-editor-navigation">
        <Link
          to="/products"
          className="product-button product-button-secondary"
          onClick={event => {
            if (saving || imageBusy || lifecycleBusy) {
              event.preventDefault();
            }
          }}
        >
          Back to Products
        </Link>
      </div>

      <div className="product-page-heading">
        <div className="product-heading-title">
          <PackagePlus size={28} />

          <div>
            <h1>{productId ? "Edit Product Draft" : "Add Product"}</h1>
            <p>Create and manage your product information.</p>
          </div>
        </div>

        <span className="product-draft-badge">Draft</span>

        {(dirty || independentDirty) && (
          <span
            className="product-unsaved-indicator"
            role="status"
          >
            Unsaved changes
          </span>
        )}
      </div>

      <ProductVersionConflict
        conflict={productVersion.conflict}
        uncertain={
          productVersion.uncertain ||
          versionUnavailable
        }
        disabled={operationBusy}
        onReload={reloadLatestProduct}
      />

      {catalogError && (
        <div className="product-alert product-alert-error">
          <span>{catalogError}</span>

          <button
            type="button"
            className="product-button product-button-secondary"
            onClick={() => setReload(value => value + 1)}
          >
            <RefreshCw size={16} /> Retry
          </button>
        </div>
      )}

      <form onSubmit={event => saveDraft(event)} noValidate>
        <fieldset
          disabled={saving || lifecycleBusy}
          className="product-form-fieldset"
        >
          <ProductSection
            title="General Information"
            description="Basic information about your product."
          >
            <div className="product-form-grid">
              {field("name", "Product name", {
                required: true,
                maxLength: 200,
                placeholder: "Vitamin C Face Serum"
              })}

              {field("brandName", "Brand name", {
                maxLength: 150
              })}
            </div>

            <ProductField
              label="Product slug"
              value={getProductSlug(form)}
              error={errors.slug}
              readOnly={!form.customSlug}
              maxLength={220}
              onChange={event =>
                change("slug", event.target.value)
              }
            />

            <ProductCheckbox
              label="Customize product URL slug"
              checked={form.customSlug}
              onChange={checked => {
                setForm(previous => ({
                  ...previous,
                  customSlug: checked,
                  slug: getProductSlug(previous)
                }));
                setSaveMessage("");
              }}
            />

            <div className="product-field">
              <label htmlFor="product-category">
                Category <span className="product-required">*</span>
              </label>

              <select
                id="product-category"
                value={form.categoryId}
                disabled={catalogLoading || Boolean(catalogError)}
                aria-invalid={Boolean(errors.categoryId)}
                onChange={event =>
                  change("categoryId", event.target.value)
                }
              >
                <option value="">
                  {catalogLoading
                    ? "Loading categories..."
                    : "Select category"}
                </option>

                {categoryOptions.map(option => (
                  <option
                    key={option.value}
                    value={option.value}
                  >
                    {option.label}
                  </option>
                ))}
              </select>

              {errors.categoryId && (
                <small className="product-field-error">
                  {errors.categoryId}
                </small>
              )}

              <small>
                Inactive categories can be used for drafts,
                but cannot be published.
              </small>
            </div>

            <div className="product-field">
              <label>Collections (optional)</label>

              <div className="product-collection-list">
                {catalogLoading ? (
                  <small>Loading collections...</small>
                ) : collections.length === 0 ? (
                  <small>No collections available.</small>
                ) : collections.map(collection => (
                  <ProductCheckbox
                    key={collection._id}
                    label={
                      collection.name +
                      (collection.isActive ? "" : " (Inactive)")
                    }
                    checked={form.collectionIds.includes(
                      collection._id
                    )}
                    disabled={Boolean(catalogError)}
                    onChange={checked =>
                      changeCollection(collection._id, checked)
                    }
                  />
                ))}
              </div>

              <small>{form.collectionIds.length}/50 selected</small>

              {errors.collectionIds && (
                <small className="product-field-error">
                  {errors.collectionIds}
                </small>
              )}
            </div>

            {field("shortDescription", "Short description", {
              multiline: true,
              rows: 3,
              maxLength: 500
            })}

            {field("description", "Product description", {
              multiline: true,
              rows: 6,
              maxLength: 20000,
              help: "Required before publishing."
            })}
          </ProductSection>

          <ProductSection
            title="Pricing & Tax"
            description="Set product prices in Indian rupees."
          >
            <div className="product-form-grid">
              {field("mrp", "MRP (₹)", {
                required: true,
                inputMode: "decimal",
                placeholder: "599.00"
              })}

              {field("sellingPrice", "Selling price (₹)", {
                required: true,
                inputMode: "decimal",
                placeholder: "499.00"
              })}

              {field("costPrice", "Cost price (₹)", {
                inputMode: "decimal",
                placeholder: "Optional"
              })}

              {field("gstRate", "GST rate (%)", {
                inputMode: "decimal",
                placeholder: "Not configured",
                help: "Select the applicable rate. Zero is an explicit rate."
              })}
            </div>

            {pricing && (
              <div className="product-pricing-preview">
                <div>
                  <small>Customer pays</small>
                  <strong>
                    ₹{paiseToRupees(pricing.sellingPrice)}
                  </strong>
                </div>

                <div>
                  <small>Discount</small>
                  <strong>{pricing.discountPercent}%</strong>
                </div>

                <div>
                  <small>Taxable amount</small>
                  <strong>
                    {pricing.taxableAmount === null
                      ? "Not configured"
                      : `₹${paiseToRupees(pricing.taxableAmount)}`}
                  </strong>
                </div>

                <div>
                  <small>Included GST</small>
                  <strong>
                    {pricing.gstAmount === null
                      ? "Not configured"
                      : `₹${paiseToRupees(pricing.gstAmount)}`}
                  </strong>
                </div>
              </div>
            )}

            <small className="product-help">
              Selling price is GST-inclusive when a rate is configured.
              This is a pricing preview, not an invoice calculation.
            </small>
          </ProductSection>

          <ProductSection
            title="Inventory"
            description="Manage product identification and stock."
          >
            <div className="product-form-grid">
              {field("sku", "SKU", {
                required: true,
                maxLength: 80,
                placeholder: "SERUM-001"
              })}

              {field("barcode", "Barcode", {
                maxLength: 80
              })}

              {field("stockQuantity", "Stock quantity", {
                inputMode: "numeric"
              })}

              {field("lowStockThreshold", "Low stock threshold", {
                inputMode: "numeric"
              })}
            </div>

            <ProductCheckbox
              label="Track inventory"
              checked={form.trackInventory}
              onChange={changeTracking}
            />

            <ProductCheckbox
              label="Allow backorders"
              checked={form.allowBackorders}
              disabled={!form.trackInventory}
              onChange={checked =>
                change("allowBackorders", checked)
              }
            />

            {field("netQuantity", "Net quantity", {
              maxLength: 100,
              placeholder: "30 ml",
              help: "Required before publishing."
            })}
          </ProductSection>

          <ProductImageManager
            key={productId || "new-product"}
            productId={productId}
            versionController={versionController}
            disabled={
              saving ||
              lifecycleBusy ||
              versionBlocked
            }
            onBusyChange={setImageBusy}
            onDirtyChange={handleImageDirty}
            onUncertainChange={setImageUncertain}
          />

          <ProductAdditionalDetails
            form={form}
            errors={errors}
            onChange={change}
            onPendingChange={handlePendingInput}
          />

          {independentDirty && (
            <div className="product-alert product-alert-error">
              Complete pending beauty details and save
              modified image alt text separately.
            </div>
          )}

          {saveError && (
            <div
              role="alert"
              className="product-alert product-alert-error"
            >
              {saveError}
            </div>
          )}

          {saveMessage && (
            <div
              role="status"
              className="product-alert product-alert-success"
            >
              <CheckCircle size={18} />
              {saveMessage}
            </div>
          )}

          {productId && (
            <small className="product-help">
              Draft ID: {productId}
            </small>
          )}

          <div className="product-form-actions">
            <button
              type="submit"
              className="product-button product-button-primary"
              disabled={
                saving ||
                lifecycleBusy ||
                imageBusy ||
                catalogLoading ||
                Boolean(catalogError) ||
                operationUncertain
              }
            >
              <Save size={18} />
              {saving
                ? "Saving..."
                : productId
                  ? "Update Draft"
                  : "Save Draft"}
            </button>
          </div>
        </fieldset>
      </form>

      <ProductLifecycle
        productId={productId}
        status="draft"
        versionController={versionController}
        disabled={
          versionBlocked ||
          saving ||
          imageBusy ||
          catalogLoading ||
          Boolean(catalogError) ||
          operationUncertain
        }
        hasUnsavedChanges={dirty || independentDirty}
        onUncertainChange={setLifecycleUncertain}
        beforePublish={preparePublishing}
        onBusyChange={setLifecycleBusy}
        onCompleted={() => {
          if (!mounted.current) return;

          navigationGuard.allowNextNavigation("/products");
          navigate("/products", { replace: true });
        }}
      />

      <ProductNavigationDialog
        blocker={navigationGuard.blocker}
        busy={operationBusy}
        uncertain={operationUncertain}
        independentDirty={independentDirty}
        canSave={canSaveAndLeave({
          dirty,
          busy: operationBusy,
          uncertain: operationUncertain,
          independentDirty,
          saveAvailable:
            !catalogLoading && !catalogError
        })}
        onSave={() =>
          saveDraft(null, { leaveAfterSave: true })
        }
      />
    </div>
  );
}
