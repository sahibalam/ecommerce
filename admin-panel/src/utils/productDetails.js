export const SKIN_TYPES = Object.freeze([
  "Normal",
  "Dry",
  "Oily",
  "Combination",
  "Sensitive",
  "All Skin Types"
]);

export const HAIR_TYPES = Object.freeze([
  "Straight",
  "Wavy",
  "Curly",
  "Coily",
  "Dry",
  "Oily",
  "All Hair Types"
]);

export function addDetailItem(
  items,
  value,
  maxItems = 20,
  maxLength = 80
) {
  const normalized = String(value ?? "").trim();

  if (!normalized) {
    throw new Error("Enter a value first.");
  }

  if (normalized.length > maxLength) {
    throw new Error(
      `Maximum ${maxLength} characters allowed.`
    );
  }

  if (
    items.some(item =>
      item.toLowerCase() === normalized.toLowerCase()
    )
  ) {
    throw new Error("This value already exists.");
  }

  if (items.length >= maxItems) {
    throw new Error(
      `Maximum ${maxItems} values allowed.`
    );
  }

  return [...items, normalized];
}

export function removeDetailItem(items, value) {
  return items.filter(item => item !== value);
}

export function toggleDetailItem(items, value) {
  return items.includes(value)
    ? removeDetailItem(items, value)
    : addDetailItem(items, value);
}

export function createSeoPreview(form, slug = "") {
  const title =
    String(form.seoTitle ?? "").trim() ||
    String(form.name ?? "").trim() ||
    "Product title";

  const description =
    String(form.seoDescription ?? "").trim() ||
    String(form.shortDescription ?? "").trim() ||
    "Your product description will appear here.";

  return {
    title,
    description,
    path: `/products/${slug || "product-slug"}`
  };
}
