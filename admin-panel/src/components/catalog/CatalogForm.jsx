import { useState } from "react";
import CategoryImageEditor from "./CategoryImageEditor";

import {
  createCatalogForm,
  generateSlug,
  validateCatalogForm,
  buildCatalogPayload,
  getCatalogError
} from "../../utils/catalogUtils";

export default function CatalogForm({
  type,
  item,
  parents,
  parentsReady,
  onSave,
  onCancel
}) {
  const category = type === "categories";
  const label = category ? "Category" : "Collection";

  const [form, setForm] = useState(
    () => createCatalogForm(item)
  );

  const [customSlug, setCustomSlug] = useState(
    Boolean(item)
  );

  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  function change(field, value) {
    setForm(previous => ({
      ...previous,
      [field]: value
    }));
  }

  async function handleSubmit(event) {
    event.preventDefault();

    if (saving || (category && !parentsReady)) return;

    const validationError = validateCatalogForm(
      form,
      customSlug
    );

    if (validationError) {
      setError(validationError);
      return;
    }

    setError("");
    setSaving(true);

    try {
      await onSave(
        buildCatalogPayload(type, form, customSlug)
      );
    } catch (requestError) {
      setError(getCatalogError(requestError));
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="admin-card catalog-editor">
      <div className="catalog-section-heading">
        <h2>{item ? "Edit" : "Add New"} {label}</h2>

        <button
          type="button"
          className="catalog-secondary-button"
          disabled={saving}
          onClick={onCancel}
        >
          Cancel
        </button>
      </div>

      {error && (
        <div className="error-alert" role="alert">
          {error}
        </div>
      )}

      <form onSubmit={handleSubmit}>
        <fieldset disabled={saving}>
          <div className="catalog-form-grid">

            <label className="catalog-field">
              <span>{label} Name *</span>
              <input
                required
                minLength={2}
                maxLength={100}
                value={form.name}
                onChange={e => change("name", e.target.value)}
              />
            </label>

            <label className="catalog-field">
              <span>URL Slug</span>
              <input
                required={customSlug}
                maxLength={120}
                readOnly={!customSlug}
                value={
                  customSlug
                    ? form.slug
                    : generateSlug(form.name)
                }
                onChange={e => change("slug", e.target.value)}
              />
            </label>

            {!item && (
              <label className="catalog-checkbox catalog-full">
                <input
                  type="checkbox"
                  checked={customSlug}
                  onChange={e => {
                    if (e.target.checked) {
                      change("slug", generateSlug(form.name));
                    }

                    setCustomSlug(e.target.checked);
                  }}
                />
                Customize URL slug
              </label>
            )}

            {item && (
              <p className="catalog-help catalog-full">
                The existing slug is preserved unless you edit it.
                Changing it may affect existing website links.
              </p>
            )}

            {category && (
              <label className="catalog-field">
                <span>Parent Category</span>
                <select
                  disabled={!parentsReady}
                  value={form.parentId}
                  onChange={e =>
                    change("parentId", e.target.value)
                  }
                >
                  <option value="">
                    None — Root Category
                  </option>

                  {parents
                    .filter(parent => parent._id !== item?._id)
                    .map(parent => (
                      <option key={parent._id} value={parent._id}>
                        {parent.name}
                        {!parent.isActive ? " (Inactive)" : ""}
                      </option>
                    ))}
                </select>
              </label>
            )}

            <label className="catalog-field">
              <span>Display Order</span>
              <input
                type="number"
                min={0}
                max={100000}
                step={1}
                required
                value={form.displayOrder}
                onChange={e =>
                  change("displayOrder", e.target.value)
                }
              />
            </label>

            <label className="catalog-field catalog-full">
              <span>Description</span>
              <textarea
                rows={4}
                maxLength={2000}
                value={form.description}
                onChange={e =>
                  change("description", e.target.value)
                }
              />
            </label>

            <label className="catalog-checkbox">
              <input
                type="checkbox"
                checked={form.isActive}
                onChange={e =>
                  change("isActive", e.target.checked)
                }
              />
              Active
            </label>

            {!category && (
              <label className="catalog-checkbox">
                <input
                  type="checkbox"
                  checked={form.isFeatured}
                  onChange={e =>
                    change("isFeatured", e.target.checked)
                  }
                />
                Featured on homepage
              </label>
            )}
          </div>

          <div className="catalog-seo-section">
            <h3>SEO Settings</h3>

            <div className="catalog-form-grid">
              <label className="catalog-field catalog-full">
                <span>SEO Title ({form.seoTitle.length}/70)</span>
                <input
                  maxLength={70}
                  value={form.seoTitle}
                  onChange={e =>
                    change("seoTitle", e.target.value)
                  }
                />
              </label>

              <label className="catalog-field catalog-full">
                <span>
                  SEO Description ({form.seoDescription.length}/160)
                </span>
                <textarea
                  rows={3}
                  maxLength={160}
                  value={form.seoDescription}
                  onChange={e =>
                    change("seoDescription", e.target.value)
                  }
                />
              </label>
            </div>
          </div>

          <p className="catalog-help">
            {category ? (item ? "Manage the category image below." : "Save the category first, then edit it to upload an image.") : "Image upload will be available after storage integration."}
          </p>

          <div className="catalog-form-actions">
            <button
              type="button"
              className="catalog-secondary-button"
              disabled={saving}
              onClick={onCancel}
            >
              Cancel
            </button>

            <button
              type="submit"
              className="primary-button"
              disabled={saving || (category && !parentsReady)}
            >
              {saving ? "Saving..." : `Save ${label}`}
            </button>
          </div>
        </fieldset>
      </form>
      {category && item && <CategoryImageEditor item={item} />}
    </section>
  );
}
