import { getVariantInventoryStatus } from "./variantListPresentation.js";

import {
  buildProductListQuery,
  isProductId
} from "./productRouting.js";

export const PRODUCT_SORT_OPTIONS = Object.freeze([
  { value: "createdAt:desc", label: "Newest first" },
  { value: "createdAt:asc", label: "Oldest first" },
  { value: "updatedAt:desc", label: "Recently updated" },
  { value: "name:asc", label: "Name: A–Z" },
  { value: "name:desc", label: "Name: Z–A" },
  { value: "sellingPrice:asc", label: "Price: Low to high" },
  { value: "sellingPrice:desc", label: "Price: High to low" },
  { value: "stockQuantity:asc", label: "Stock: Low to high" },
  { value: "stockQuantity:desc", label: "Stock: High to low" },
  { value: "sku:asc", label: "SKU: A–Z" },
  { value: "sku:desc", label: "SKU: Z–A" }
]);

export function buildAdvancedProductQuery(options = {}) {
  const query = buildProductListQuery(options);

  const {
    categoryId = "",
    collectionId = "",
    featured = "",
    sortBy = "createdAt",
    sortOrder = "desc"
  } = options;

  if (
    !PRODUCT_SORT_OPTIONS.some(
      option => option.value === `${sortBy}:${sortOrder}`
    )
  ) {
    throw new Error("Invalid product sorting option.");
  }

  query.sortBy = sortBy;
  query.sortOrder = sortOrder;

  for (const [key, value] of [
    ["categoryId", categoryId],
    ["collectionId", collectionId]
  ]) {
    if (value !== "") {
      if (!isProductId(value)) {
        throw new Error(`Invalid ${key} filter.`);
      }

      query[key] = value.toLowerCase();
    }
  }

  if (featured !== "") {
    if (!["true", "false"].includes(featured)) {
      throw new Error("Invalid featured filter.");
    }

    query.featured = featured;
  }

  return query;
}

export function parseProductSort(value) {
  if (
    !PRODUCT_SORT_OPTIONS.some(
      option => option.value === value
    )
  ) {
    throw new Error("Invalid product sorting option.");
  }

  const [sortBy, sortOrder] = value.split(":");

  return { sortBy, sortOrder };
}

export function getInventoryStatus(product) {
  if (product?.productType === "variable") {
    return getVariantInventoryStatus(product);
  }
  if (product?.trackInventory === false) {
    return {
      type: "untracked",
      label: "Not tracked",
      quantity: null
    };
  }

  const quantity = product?.stockQuantity -
    (product?.reservedQuantity ?? 0);
  const threshold = product?.lowStockThreshold;

  if (
    product?.trackInventory !== true ||
    !Number.isInteger(quantity) ||
    quantity < 0 ||
    !Number.isInteger(threshold) ||
    threshold < 0
  ) {
    return {
      type: "unknown",
      label: "Unavailable",
      quantity: null
    };
  }

  if (quantity === 0) {
    return {
      type: "out",
      label: "Out of stock",
      quantity
    };
  }

  if (quantity <= threshold) {
    return {
      type: "low",
      label: "Low stock",
      quantity
    };
  }

  return {
    type: "available",
    label: "In stock",
    quantity
  };
}

export function hasProductFilters(query) {
  return Boolean(
    query.search ||
    query.status !== "all" ||
    query.categoryId ||
    query.collectionId ||
    query.featured ||
    query.sortBy !== "createdAt" ||
    query.sortOrder !== "desc"
  );
}
