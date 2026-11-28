import {
  isProductId
} from "./productRouting.js";

import {
  paiseToRupees,
  calculatePricing
} from "./productPricing.js";

import {
  getThumbnailUrl
} from "./productListPresentation.js";

export function productDetailsPath(id) {
  if (!isProductId(id)) {
    throw new Error("Invalid product ID");
  }

  return `/products/${id.toLowerCase()}`;
}

export function displayValue(value) {
  if (value === null || value === undefined) {
    return "Not configured";
  }

  if (typeof value === "boolean") {
    return value ? "Yes" : "No";
  }

  if (typeof value === "number") {
    return Number.isFinite(value)
      ? String(value)
      : "Not configured";
  }

  if (typeof value === "string") {
    return value.trim() || "Not configured";
  }

  return "Not configured";
}

export function displayPrice(value) {
  try {
    return `₹${paiseToRupees(value)}`;
  } catch {
    return "Not configured";
  }
}

export function displayDate(value) {
  if (!value) return "Not available";

  const date = new Date(value);

  if (!Number.isFinite(date.getTime())) {
    return "Not available";
  }

  return new Intl.DateTimeFormat("en-IN", {
    dateStyle: "medium",
    timeStyle: "short"
  }).format(date);
}

export function displayReference(value) {
  if (
    !value ||
    typeof value !== "object" ||
    typeof value.name !== "string" ||
    !value.name.trim()
  ) {
    return "Not available";
  }

  return value.name +
    (value.isActive === false ? " (Inactive)" : "");
}

export function getStoredPricing(product) {
  try {
    return calculatePricing({
      mrp: paiseToRupees(product.mrp),
      sellingPrice: paiseToRupees(product.sellingPrice),
      gstRate: product.gstRate ?? ""
    });
  } catch {
    return null;
  }
}

export function getReadOnlyActions(product) {
  if (!isProductId(product?._id)) return [];

  switch (product.status) {
    case "draft":
      return ["edit"];
    case "published":
      return ["unpublish", "archive"];
    default:
      return [];
  }
}

export function prepareReadOnlyImages(data) {
  if (
    !Array.isArray(data?.images) ||
    data.images.length > 10 ||
    !Number.isInteger(data.previewExpiresIn) ||
    data.previewExpiresIn <= 0
  ) {
    throw new Error("Invalid image response");
  }

  const ids = new Set();

  const images = data.images.map(image => {
    if (
      !isProductId(image?._id) ||
      ids.has(image._id.toLowerCase())
    ) {
      throw new Error("Invalid image identity");
    }

    ids.add(image._id.toLowerCase());

    return {
      ...image,
      previewUrl: getThumbnailUrl({
        previewUrl: image.previewUrl,
        expiresIn: data.previewExpiresIn
      })
    };
  });

  return images.sort((a, b) =>
    Number(Boolean(b.isPrimary)) -
    Number(Boolean(a.isPrimary)) ||
    (a.displayOrder ?? 0) -
    (b.displayOrder ?? 0)
  );
}
