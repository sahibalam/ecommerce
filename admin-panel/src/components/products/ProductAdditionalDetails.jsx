import { useState } from "react";

import {
  Plus,
  X,
  Search
} from "lucide-react";

import {
  ProductSection,
  ProductField,
  ProductCheckbox
} from "./ProductFields";

import {
  SKIN_TYPES,
  HAIR_TYPES,
  addDetailItem,
  removeDetailItem,
  toggleDetailItem,
  createSeoPreview
} from "../../utils/productDetails";

import { getProductSlug } from "../../utils/productForm";

import "../../styles/product-details.css";

function DetailList({
  label,
  values = [],
  suggestions = [],
  maxItems = 20,
  maxLength = 80,
  error,
  onChange,
  onPendingChange
}) {
  const [input, setInput] = useState("");

  function changeInput(value) {
    setInput(value);
    onPendingChange?.(label, value);
  }
  const [localError, setLocalError] = useState("");

  function add() {
    try {
      onChange(
        addDetailItem(
          values,
          input,
          maxItems,
          maxLength
        )
      );

      changeInput("");
      setLocalError("");
    } catch (error) {
      setLocalError(error.message);
    }
  }

  function toggle(value) {
    try {
      onChange(toggleDetailItem(values, value));
      setLocalError("");
    } catch (error) {
      setLocalError(error.message);
    }
  }

  return (
    <div className="product-detail-list">
      <div className="product-detail-list-heading">
        <strong>{label}</strong>
        <small>{values.length}/{maxItems}</small>
      </div>

      {suggestions.length > 0 && (
        <div className="product-detail-suggestions">
          {suggestions.map(value => (
            <button
              key={value}
              type="button"
              aria-pressed={values.includes(value)}
              className={
                "product-detail-option" +
                (values.includes(value)
                  ? " is-selected"
                  : "")
              }
              onClick={() => toggle(value)}
            >
              {value}
            </button>
          ))}
        </div>
      )}

      <div className="product-detail-input-row">
        <input
          aria-label={`Add ${label.toLowerCase()}`}
          value={input}
          maxLength={maxLength}
          placeholder={`Add ${label.toLowerCase()}...`}
          onChange={event => {
            changeInput(event.target.value);
            setLocalError("");
          }}
          onKeyDown={event => {
            if (event.key === "Enter") {
              event.preventDefault();
              add();
            }
          }}
        />

        <button
          type="button"
          className="product-button product-button-secondary"
          disabled={
            !input.trim() ||
            values.length >= maxItems
          }
          onClick={add}
        >
          <Plus size={16} />
          Add
        </button>
      </div>

      <div className="product-detail-tags">
        {values.map(value => (
          <span
            className="product-detail-tag"
            key={value}
          >
            {value}

            <button
              type="button"
              aria-label={`Remove ${value}`}
              onClick={() => {
                onChange(
                  removeDetailItem(values, value)
                );

                setLocalError("");
              }}
            >
              <X size={14} />
            </button>
          </span>
        ))}
      </div>

      {(localError || error) && (
        <small
          role="alert"
          className="product-field-error"
        >
          {localError || error}
        </small>
      )}
    </div>
  );
}

export default function ProductAdditionalDetails({
  form,
  errors = {},
  onChange,
  onPendingChange
}) {
  function field(name, label, options = {}) {
    return (
      <ProductField
        label={label}
        value={form[name] ?? ""}
        error={errors[name]}
        onChange={event =>
          onChange(name, event.target.value)
        }
        {...options}
      />
    );
  }

  let slug = "";

  try {
    slug = getProductSlug(form);
  } catch {
    // Invalid slug is handled by the main form.
  }

  const seo = createSeoPreview(form, slug);

  return (
    <>
      <ProductSection
        title="Beauty & Product Details"
        description="Help customers understand product suitability, ingredients and usage."
      >
        <DetailList
          label="Skin types"
          onPendingChange={onPendingChange}
          values={form.skinTypes}
          suggestions={SKIN_TYPES}
          error={errors.skinTypes}
          onChange={value =>
            onChange("skinTypes", value)
          }
        />

        <DetailList
          label="Hair types"
          onPendingChange={onPendingChange}
          values={form.hairTypes}
          suggestions={HAIR_TYPES}
          error={errors.hairTypes}
          onChange={value =>
            onChange("hairTypes", value)
          }
        />

        {field("ingredients", "Ingredients", {
          multiline: true,
          rows: 5,
          maxLength: 10000,
          placeholder: "Enter the product ingredient list"
        })}

        <DetailList
          label="Product benefits"
          onPendingChange={onPendingChange}
          values={form.benefits}
          maxItems={30}
          maxLength={500}
          error={errors.benefits}
          onChange={value =>
            onChange("benefits", value)
          }
        />

        {field("howToUse", "How to use", {
          multiline: true,
          rows: 4,
          maxLength: 5000,
          placeholder: "Describe the recommended usage"
        })}

        {field(
          "safetyInstructions",
          "Safety instructions",
          {
            multiline: true,
            rows: 4,
            maxLength: 5000,
            placeholder: "Warnings, precautions and storage instructions"
          }
        )}

        <div className="product-form-grid">
          {field("shelfLife", "Shelf life", {
            maxLength: 100,
            placeholder: "24 months"
          })}

          {field(
            "countryOfOrigin",
            "Country of origin",
            {
              maxLength: 100,
              placeholder: "India"
            }
          )}
        </div>

        {field(
          "manufacturer",
          "Manufacturer details",
          {
            multiline: true,
            rows: 4,
            maxLength: 2000,
            placeholder: "Manufacturer name and address"
          }
        )}
      </ProductSection>

      <ProductSection
        title="Search Engine Optimization"
        description="Customize the product title and description used for search engine metadata."
      >
        {field("seoTitle", "SEO title", {
          maxLength: 70,
          placeholder: "Optional custom search title",
          help: `${(form.seoTitle ?? "").length}/70 characters`
        })}

        {field(
          "seoDescription",
          "SEO description",
          {
            multiline: true,
            rows: 3,
            maxLength: 160,
            placeholder: "Optional search description",
            help: `${(form.seoDescription ?? "").length}/160 characters`
          }
        )}

        <div className="product-seo-preview">
          <div className="product-seo-preview-heading">
            <Search size={17} />
            <strong>Search result preview</strong>
          </div>

          <small className="product-seo-url">
            yourbrand.com{seo.path}
          </small>

          <div className="product-seo-title">
            {seo.title}
          </div>

          <p className="product-seo-description">
            {seo.description}
          </p>

          <small className="product-help">
            Illustrative preview only. Search engines
            may display different titles and descriptions.
          </small>
        </div>
      </ProductSection>

      <ProductSection
        title="Product Visibility"
        description="Choose which promotional sections may display this product after publication."
      >
        <div className="product-visibility-option">
          <ProductCheckbox
            label="Featured Product"
            checked={form.isFeatured}
            onChange={value =>
              onChange("isFeatured", value)
            }
          />
          <small>
            Eligible for featured product sections.
          </small>
        </div>

        <div className="product-visibility-option">
          <ProductCheckbox
            label="Best Seller"
            checked={form.isBestSeller}
            onChange={value =>
              onChange("isBestSeller", value)
            }
          />
          <small>
            Manually include in best seller sections.
          </small>
        </div>

        <div className="product-visibility-option">
          <ProductCheckbox
            label="New Arrival"
            checked={form.isNewArrival}
            onChange={value =>
              onChange("isNewArrival", value)
            }
          />
          <small>
            Eligible for new arrival sections.
          </small>
        </div>

        <p className="product-help">
          These settings do not publish the product.
          Draft products remain unpublished.
        </p>
      </ProductSection>
    </>
  );
}
