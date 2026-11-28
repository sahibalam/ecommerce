import { useState } from "react";

import {
  BOOLEAN_FILTERS,
  rupeesToPaise
} from "../../utils/shopFilters";

import { orderCategories } from "../../utils/shopCatalog";

export default function ShopFilters({
  filters,
  categories,
  collections,
  catalogLoading,
  catalogError,
  onCatalogRetry,
  onChange,
  onClear,
  onApply
}) {
  const [draft, setDraft] = useState(filters);
  const [error, setError] = useState("");

  function update(key, value) {
    setDraft(previous => ({ ...previous, [key]: value }));
    setError("");
  }

  function submit(event) {
    event.preventDefault();

    try {
      const min = rupeesToPaise(draft.minPrice);
      const max = rupeesToPaise(draft.maxPrice);

      if (min !== undefined && max !== undefined && min > max) {
        throw new Error("Minimum price cannot exceed maximum price.");
      }

      onChange({
        ...draft,
        minPrice: draft.minPrice.trim(),
        maxPrice: draft.maxPrice.trim(),
        page: 1
      });

      onApply?.();
    } catch (failure) {
      setError(failure.message);
    }
  }

  const ordered = orderCategories(categories);

  return (
    <form className="shop-filter-form" onSubmit={submit}>
      <div className="shop-filter-heading">
        <h2>Filters</h2>
        <button type="button" className="shop-text-button" onClick={onClear}>
          Clear all
        </button>
      </div>

      {catalogLoading && <p role="status">Loading categories...</p>}

      {catalogError && (
        <div className="shop-filter-error" role="alert">
          <p>{catalogError}</p>
          <button type="button" onClick={onCatalogRetry}>
            Retry catalog
          </button>
        </div>
      )}

      <fieldset>
        <legend>Categories</legend>

        <label className="shop-choice">
          <input
            type="radio"
            name="shop-category"
            checked={!draft.category}
            onChange={() => update("category", "")}
          />
          All categories
        </label>

        {draft.category && !ordered.some(item => item.slug === draft.category) && (
          <label className="shop-choice">
            <input type="radio" checked readOnly name="shop-category" />
            {draft.category.replaceAll("-", " ")}
          </label>
        )}

        {ordered.map(item => (
          <label
            key={item.id}
            className={`shop-choice ${item.depth ? "shop-child-category" : ""}`}
          >
            <input
              type="radio"
              name="shop-category"
              checked={draft.category === item.slug}
              onChange={() => update("category", item.slug)}
            />
            {item.name}
          </label>
        ))}
      </fieldset>

      <fieldset>
        <legend>Collections</legend>

        <label className="shop-choice">
          <input
            type="radio"
            name="shop-collection"
            checked={!draft.collection}
            onChange={() => update("collection", "")}
          />
          All collections
        </label>

        {draft.collection && !collections.some(item => item.slug === draft.collection) && (
          <label className="shop-choice">
            <input type="radio" checked readOnly name="shop-collection" />
            {draft.collection.replaceAll("-", " ")}
          </label>
        )}

        {collections.map(item => (
          <label key={item.id} className="shop-choice">
            <input
              type="radio"
              name="shop-collection"
              checked={draft.collection === item.slug}
              onChange={() => update("collection", item.slug)}
            />
            {item.name}
          </label>
        ))}
      </fieldset>

      <fieldset>
        <legend>Price range (₹)</legend>

        <div className="shop-price-inputs">
          <label>
            Minimum
            <input
              type="text"
              inputMode="decimal"
              maxLength={11}
              placeholder="0"
              value={draft.minPrice}
              onChange={event => update("minPrice", event.target.value)}
            />
          </label>

          <label>
            Maximum
            <input
              type="text"
              inputMode="decimal"
              maxLength={11}
              placeholder="Any"
              value={draft.maxPrice}
              onChange={event => update("maxPrice", event.target.value)}
            />
          </label>
        </div>
      </fieldset>

      <fieldset>
        <legend>Availability & product types</legend>

        {BOOLEAN_FILTERS.map(({ key, label }) => (
          <label className="shop-choice" key={key}>
            <input
              type="checkbox"
              checked={draft[key]}
              onChange={event => update(key, event.target.checked)}
            />
            {label}
          </label>
        ))}
      </fieldset>

      {error && (
        <p className="shop-filter-error" role="alert">{error}</p>
      )}

      <button className="button shop-apply-button" type="submit">
        Apply filters
      </button>
    </form>
  );
}
