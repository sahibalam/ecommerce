import { paiseToRupees } from "./productPricing.js";

export function displayProductPrice(product, mrp = false) {
  try {
    if (product.productType !== "variable") {
      return `₹${paiseToRupees(
        mrp ? product.mrp : product.sellingPrice
      )}`;
    }

    const summary = product.variantSummary;

    if (!summary?.activeVariantCount) {
      return "Not configured";
    }

    const min = mrp ? summary.minMrp : summary.minPrice;
    const max = mrp ? summary.maxMrp : summary.maxPrice;

    const first = `₹${paiseToRupees(min)}`;
    const last = `₹${paiseToRupees(max)}`;

    return min === max ? first : `${first} – ${last}`;
  } catch {
    return "—";
  }
}

export function getVariantInventoryStatus(product) {
  const summary = product.variantSummary;

  if (
    !summary ||
    !Number.isSafeInteger(summary.availableQuantity) ||
    summary.availableQuantity < 0
  ) {
    return {
      type: "unknown",
      label: "Unavailable",
      quantity: null
    };
  }

  const quantity = summary.availableQuantity;

  if (!summary.activeVariantCount) {
    return {
      type: "out",
      label: "No active variants",
      quantity
    };
  }

  if (quantity === 0) {
    return {
      type: "out",
      label: "Out of stock",
      quantity
    };
  }

  if (summary.lowStockVariantCount > 0) {
    return {
      type: "low",
      label: "Some variants low",
      quantity
    };
  }

  return {
    type: "available",
    label: "In stock",
    quantity
  };
}
