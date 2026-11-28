import { useEffect, useRef, useState } from "react";
import { AlertTriangle, Save } from "lucide-react";

import {
  getNavigationWarning
} from "../../utils/productUnsavedChanges";

import "../../styles/product-navigation.css";

export default function ProductNavigationDialog({
  blocker,
  busy = false,
  uncertain = false,
  independentDirty = false,
  canSave = false,
  onSave
}) {
  const dialogRef = useRef(null);
  const saveLock = useRef(false);
  const latestBlocker = useRef(blocker);

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const blocked = blocker.state === "blocked";

  useEffect(() => {
    latestBlocker.current = blocker;
  }, [blocker]);

  useEffect(() => {
    const dialog = dialogRef.current;

    if (!dialog || !blocked) return;

    if (!dialog.open) dialog.showModal();

    return () => {
      if (dialog.open) dialog.close();
    };
  }, [blocked]);

  if (!blocked) return null;

  function stay() {
    if (saveLock.current) return;

    setError("");

    if (blocker.state === "blocked") {
      blocker.reset();
    }
  }

  function leave() {
    if (
      !busy &&
      !saveLock.current &&
      blocker.state === "blocked"
    ) {
      setError("");
      blocker.proceed();
    }
  }

  async function saveAndLeave() {
    if (
      !canSave ||
      busy ||
      saveLock.current ||
      blocker.state !== "blocked"
    ) return;

    saveLock.current = true;
    setSaving(true);
    setError("");

    try {
      const saved = await onSave?.();

      if (saved === true) {
        const current = latestBlocker.current;

        if (current.state === "blocked") {
          current.proceed();
        }
      } else {
        setError(
          "Draft could not be saved. Stay on this page and review the product form."
        );
      }
    } catch {
      setError(
        "Save could not be confirmed. Your changes have not been discarded."
      );
    } finally {
      saveLock.current = false;
      setSaving(false);
    }
  }

  return (
    <dialog
      ref={dialogRef}
      className="product-navigation-dialog"
      aria-labelledby="product-navigation-title"
      onCancel={event => {
        event.preventDefault();
        stay();
      }}
    >
      <div className="product-navigation-heading">
        <AlertTriangle size={26} />

        <div>
          <h2 id="product-navigation-title">
            {saving
              ? "Saving Draft"
              : busy
                ? "Operation in Progress"
                : uncertain
                  ? "Unconfirmed Operation"
                  : "Unsaved Changes"}
          </h2>

          <p>
            {getNavigationWarning({ busy, uncertain })}
          </p>
        </div>
      </div>

      {independentDirty && (
        <p className="product-navigation-note">
          Save image alt text separately and add any
          pending beauty detail inputs before leaving.
          Save Draft does not save these inputs.
        </p>
      )}

      {error && (
        <p role="alert" className="product-navigation-error">
          {error}
        </p>
      )}

      <div className="product-navigation-actions">
        {(canSave || saving) && (
          <button
            type="button"
            className="product-button product-button-primary product-navigation-save"
            disabled={busy || saving}
            onClick={saveAndLeave}
          >
            <Save size={16} />
            {saving ? "Saving..." : "Save Draft & Leave"}
          </button>
        )}

        <button
          type="button"
          className="product-button product-button-secondary"
          disabled={saving}
          onClick={stay}
        >
          Stay on Page
        </button>

        {!busy && !saving && (
          <button
            type="button"
            className="product-navigation-discard"
            onClick={leave}
          >
            {uncertain ? "Leave Anyway" : "Discard & Leave"}
          </button>
        )}
      </div>
    </dialog>
  );
}
