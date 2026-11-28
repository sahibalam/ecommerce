import { isProductId } from "./productRouting.js";

export function getDeletionEligibility(product) {
  if (!product || !isProductId(product._id)) {
    return {
      allowed: false,
      reason: "Invalid product record."
    };
  }

  if (product.status !== "draft") {
    return {
      allowed: false,
      reason: "Only draft products can be deleted."
    };
  }

  if (product.publishedAt !== null) {
    return {
      allowed: false,
      reason: "Previously published products cannot be deleted."
    };
  }

  if (!Array.isArray(product.images)) {
    return {
      allowed: false,
      reason: "Product image information is unavailable."
    };
  }

  if (product.images.length > 0) {
    return {
      allowed: false,
      reason: "Remove product images before deleting this draft."
    };
  }

  if (
    typeof product.sku !== "string" ||
    !/^[A-Z0-9][A-Z0-9._-]{1,79}$/.test(product.sku)
  ) {
    return {
      allowed: false,
      reason: "Product SKU is invalid."
    };
  }

  return {
    allowed: true,
    reason: ""
  };
}

export function canConfirmDeletion(product, confirmation) {
  return getDeletionEligibility(product).allowed &&
    confirmation === product.sku;
}

export function validateDeletionResult(result, productId) {
  if (
    !isProductId(productId) ||
    !result ||
    result.id !== productId
  ) {
    throw new Error("Invalid deletion response");
  }

  return true;
}

export function isUncertainDeletionError(error) {
  return !error?.response ||
    error.response.status >= 500 ||
    error.response.status === 404;
}

export function getDeletionError(error) {
  if (isUncertainDeletionError(error)) {
    return "Deletion status could not be confirmed. Reload the product list before trying again.";
  }

  const messages = {
    PRODUCT_DELETE_NOT_ALLOWED:
      "This product is no longer eligible for permanent deletion.",
    PRODUCT_HAS_ACTIVE_UPLOADS:
      "Unfinished image uploads must be resolved first.",
    PRODUCT_IMAGE_CLEANUP_PENDING:
      "Image cleanup is pending. Try again after cleanup completes.",
    PRODUCT_UPDATE_CONFLICT:
      "The product has changed. Reload before continuing.",
    ADMIN_AUTH_REQUIRED:
      "Your session has expired. Sign in again.",
    ADMIN_SESSION_INVALID:
      "Your session has expired. Sign in again.",
    PRODUCT_ACCESS_DENIED:
      "You do not have permission to delete this product."
  };

  const code = error?.response?.data?.code;

  return Object.hasOwn(messages, code)
    ? messages[code]
    : "Unable to delete this product.";
}
