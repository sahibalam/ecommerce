import { useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Trash2, AlertTriangle } from "lucide-react";

import { ProductSection } from "./ProductFields";
import { deleteProduct } from "../../services/productService";

import {
  getDeletionEligibility,
  canConfirmDeletion,
  validateDeletionResult,
  isUncertainDeletionError,
  getDeletionError
} from "../../utils/productDeletion";

import "../../styles/product-deletion.css";

export default function ProductDeletion({
  product,
  disabled = false,
  onBusyChange
}) {
  const navigate = useNavigate();

  const [confirming, setConfirming] = useState(false);
  const [confirmation, setConfirmation] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [uncertain, setUncertain] = useState(false);

  const lock = useRef(false);

  const eligibility = getDeletionEligibility(product);

  function cancel() {
    if (lock.current || uncertain) return;

    setConfirming(false);
    setConfirmation("");
    setError("");
  }

  async function executeDeletion() {
    if (
      lock.current ||
      disabled ||
      uncertain ||
      !confirming ||
      !canConfirmDeletion(product, confirmation)
    ) {
      return;
    }

    lock.current = true;
    setBusy(true);
    setError("");
    onBusyChange?.(true);

    let keepLocked = false;

    try {
      const result = await deleteProduct(product._id, product.__v);

      validateDeletionResult(result, product._id);

      keepLocked = true;

      navigate("/products", {
        replace: true
      });
    } catch (error) {
      keepLocked = isUncertainDeletionError(error);

      setUncertain(keepLocked);
      setError(getDeletionError(error));
    } finally {
      if (!keepLocked) {
        lock.current = false;
        setBusy(false);
        onBusyChange?.(false);
      } else {
        setBusy(false);
      }
    }
  }

  return (
    <ProductSection
      title="Danger Zone"
      description="Permanent product deletion cannot be undone."
    >
      <div className="product-deletion-zone">
        <div className="product-deletion-heading">
          <Trash2 size={20} />

          <div>
            <strong>Delete Product</strong>

            <p>
              Only never-published drafts without images
              are eligible for permanent deletion.
            </p>
          </div>
        </div>

        {!eligibility.allowed ? (
          <p className="product-help">
            {eligibility.reason}
          </p>
        ) : (
          <>
            {!confirming && (
              <button
                type="button"
                className="product-delete-button"
                disabled={disabled || busy || uncertain}
                onClick={() => setConfirming(true)}
              >
                <Trash2 size={16} />
                Delete Product
              </button>
            )}

            {confirming && (
              <div className="product-delete-confirmation">
                <div className="product-delete-warning">
                  <AlertTriangle size={20} />

                  <strong>
                    This action cannot be undone.
                  </strong>
                </div>

                <p>
                  You are about to permanently delete
                  {" "}<strong>{product.name}</strong>.
                </p>

                <p className="product-help">
                  The server will also check for unfinished
                  image uploads and pending cleanup jobs.
                </p>

                <label className="product-delete-label">
                  Type <strong>{product.sku}</strong>
                  {" "}to confirm

                  <input
                    value={confirmation}
                    autoComplete="off"
                    spellCheck={false}
                    disabled={busy || uncertain}
                    onChange={event =>
                      setConfirmation(event.target.value)
                    }
                    placeholder="Enter exact product SKU"
                  />
                </label>

                {error && (
                  <div
                    role="alert"
                    className="product-alert product-alert-error"
                  >
                    {error}
                  </div>
                )}

                {uncertain ? (
                  <Link
                    to="/products"
                    replace
                    className="product-button product-button-secondary"
                  >
                    Return to Product List
                  </Link>
                ) : (
                  <div className="product-delete-actions">
                    <button
                      type="button"
                      className="product-button product-button-secondary"
                      disabled={busy}
                      onClick={cancel}
                    >
                      Cancel
                    </button>

                    <button
                      type="button"
                      className="product-delete-button"
                      disabled={
                        disabled ||
                        busy ||
                        !canConfirmDeletion(product, confirmation)
                      }
                      onClick={executeDeletion}
                    >
                      {busy
                        ? "Deleting..."
                        : "Delete Permanently"}
                    </button>
                  </div>
                )}
              </div>
            )}
          </>
        )}
      </div>
    </ProductSection>
  );
}
