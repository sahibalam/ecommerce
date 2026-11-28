import { useRef, useState } from "react";

import {
  Globe,
  Archive,
  EyeOff,
  RefreshCw
} from "lucide-react";

import { ProductSection } from "./ProductFields";

import productService from "../../services/productService";

import {
  getLifecycleActions,
  getPublishingError,
  isUncertainLifecycleError,
  validateLifecycleResult
} from "../../utils/productPublishing";

import "../../styles/product-publishing.css";

const labels = {
  publish: "Publish Product",
  unpublish: "Unpublish Product",
  archive: "Archive Product"
};

const descriptions = {
  publish:
    "Your latest product information will be saved and checked before publication.",

  unpublish:
    "The product will return to draft status and become editable.",

  archive:
    "The product will be archived. Restoring archived products is not currently supported."
};

const icons = {
  publish: Globe,
  unpublish: EyeOff,
  archive: Archive
};

export default function ProductLifecycle({
  productId,
  status,
  versionController,
  expectedVersion,
  disabled = false,
  beforePublish,
  hasUnsavedChanges = false,
  onUncertainChange,
  onBusyChange,
  onCompleted
}) {
  const [confirmation, setConfirmation] =
    useState(null);

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [uncertain, setUncertain] = useState(false);

  const lock = useRef(false);

  const actions = getLifecycleActions(status);

  async function execute() {
    const action = confirmation;

    if (
      disabled ||
      busy ||
      uncertain ||
      lock.current ||
      !productId ||
      !actions.includes(action)
    ) return;

    lock.current = true;

    setBusy(true);
    setError("");
    onBusyChange?.(true);

    try {
      if (action === "publish") {
        const ready = await beforePublish?.();

        if (!ready) {
          setConfirmation(null);
          return;
        }
      }

      const methods = {
        publish: productService.publishProduct,
        unpublish: productService.unpublishProduct,
        archive: productService.archiveProduct
      };

      const version = versionController
        ? versionController.getExpectedVersion()
        : expectedVersion;

      if (
        !Number.isSafeInteger(version) ||
        version < 0
      ) {
        throw new Error("Reload the product first.");
      }

      const result = await methods[action](
        productId,
        version
      );

      if (
        versionController &&
        !versionController.acceptMutation(
          version,
          result.__v
        )
      ) {
        throw new Error("Reload and verify product status.");
      }

      const product = validateLifecycleResult(
        result,
        productId,
        action
      );

      setConfirmation(null);

      onCompleted?.(product);

    } catch (error) {
      const conflict =
        error?.response?.status === 409 &&
        error?.response?.data?.code ===
          "PRODUCT_UPDATE_CONFLICT";

      versionController?.handleError(error);

      if (conflict) {
        setUncertain(true);
        onUncertainChange?.(true);
      }

      setError(
        conflict
          ? "Product changed. Reload before continuing."
          : getPublishingError(error)
      );

      if (isUncertainLifecycleError(error)) {
        setUncertain(true);
        onUncertainChange?.(true);
      }

      setConfirmation(null);

    } finally {
      lock.current = false;
      setBusy(false);
      onBusyChange?.(false);
    }
  }

  return (
    <ProductSection
      title="Product Publishing"
      description="Manage product availability and lifecycle."
    >
      <div className="product-publishing-status">
        <span>Current status</span>

        <span className={
          `product-status product-status-${status}`
        }>
          {status}
        </span>
      </div>

      {!productId ? (
        <p className="product-help">
          Save the draft and upload product images
          before publishing.
        </p>
      ) : status === "archived" ? (
        <p className="product-help">
          This product is archived and cannot be edited.
        </p>
      ) : (
        <div className="product-publishing-actions">
          {actions.map(action => {
            const Icon = icons[action];

            return (
              <button
                key={action}
                type="button"
                disabled={
                  disabled ||
                  busy ||
                  uncertain ||
                  Boolean(confirmation)
                }
                className={
                  "product-button " +
                  (action === "publish"
                    ? "product-button-primary"
                    : "product-button-secondary")
                }
                onClick={() => {
                  setError("");
                  setConfirmation(action);
                }}
              >
                <Icon size={17} />
                {labels[action]}
              </button>
            );
          })}
        </div>
      )}

      {confirmation && (
        <div className="product-publishing-confirmation">
          <strong>
            Confirm {labels[confirmation]}
          </strong>

          <p>{descriptions[confirmation]}</p>

          {confirmation === "archive" &&
            hasUnsavedChanges && (
              <p
                role="alert"
                className="product-alert product-alert-error"
              >
                Archiving will discard your unsaved
                product information and pending edits.
                Save them first if you want to keep them.
              </p>
            )}

          <div className="product-publishing-actions">
            <button
              type="button"
              disabled={busy}
              className="product-button product-button-secondary"
              onClick={() => setConfirmation(null)}
            >
              Cancel
            </button>

            <button
              type="button"
              disabled={disabled || busy}
              className="product-button product-button-primary"
              onClick={execute}
            >
              {busy ? "Processing..." : "Confirm"}
            </button>
          </div>
        </div>
      )}

      {error && (
        <div
          role="alert"
          className="product-alert product-alert-error"
        >
          {error}
        </div>
      )}

      {uncertain && (
        <button
          type="button"
          className="product-button product-button-secondary"
          onClick={() => window.location.reload()}
        >
          <RefreshCw size={16} />
          Reload Product Status
        </button>
      )}
    </ProductSection>
  );
}
