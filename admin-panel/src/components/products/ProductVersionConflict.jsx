import { AlertTriangle } from "lucide-react";

import "../../styles/product-version.css";

export default function ProductVersionConflict({
  conflict,
  uncertain = false,
  disabled = false,
  onReload
}) {
  if (!conflict && !uncertain) {
    return null;
  }

  return (
    <section
      className="product-version-conflict"
      role="alert"
    >
      <div className="product-version-heading">
        <AlertTriangle
          size={22}
          aria-hidden="true"
        />

        <h2>
          {conflict
            ? "Product update conflict"
            : "Product update needs verification"}
        </h2>
      </div>

      <p>
        {conflict
          ? "Another operation has modified this product. Your unsaved changes have been preserved."
          : "The latest operation could not be verified. Your unsaved changes have been preserved."}
      </p>

      {conflict && (
        <div className="product-version-values">
          <div>
            <span>Your loaded version</span>
            <strong>
              {conflict.expectedVersion ?? "Unknown"}
            </strong>
          </div>

          <div>
            <span>Observed database version</span>
            <strong>
              {conflict.currentVersion ?? "Unknown"}
            </strong>
          </div>
        </div>
      )}

      <p>
        Reload and review the latest product
        information before making further changes.
        Reloading may discard unsaved edits.
      </p>

      <button
        type="button"
        className="product-button product-button-secondary"
        disabled={disabled}
        onClick={onReload}
      >
        Reload Latest Product
      </button>
    </section>
  );
}
