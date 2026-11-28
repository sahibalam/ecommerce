import {
  validateProductPublishing
} from "./productForm.js";

import {
  validateLoadedProduct
} from "./productRouting.js";

export function getPublishingErrors(
  form,
  categories,
  images
) {
  const category = categories.find(
    item => item._id === form.categoryId
  );

  const parentId =
    typeof category?.parentId === "object"
      ? category?.parentId?._id
      : category?.parentId;

  const parentCategory = categories.find(
    item => item._id === parentId
  );

  return validateProductPublishing(form, {
    images,
    category,
    parentCategory
  });
}

export function getLifecycleActions(status) {
  switch (status) {
    case "draft":
      return ["publish", "archive"];

    case "published":
      return ["unpublish", "archive"];

    default:
      return [];
  }
}

export function validateLifecycleResult(
  item,
  id,
  action
) {
  const product = validateLoadedProduct(item, id);

  const expected = {
    publish: "published",
    unpublish: "draft",
    archive: "archived"
  }[action];

  if (!expected || product.status !== expected) {
    throw new Error("Unexpected product status.");
  }

  return product;
}

export function isUncertainLifecycleError(error) {
  return !error?.response ||
    error.response.status >= 500;
}

export function getPublishingError(error) {
  const code = error?.response?.data?.code;

  const messages = {
    PRODUCT_NOT_FOUND:
      "This product no longer exists.",

    PRODUCT_DESCRIPTION_REQUIRED:
      "Enter the product description.",

    PRODUCT_NET_QUANTITY_REQUIRED:
      "Enter the product net quantity.",

    PRODUCT_PRICE_INVALID:
      "Check the product selling price.",

    PRODUCT_GST_REQUIRED:
      "Configure the applicable GST rate.",

    PRODUCT_IMAGES_REQUIRED:
      "Upload at least one verified image.",

    PRODUCT_PRIMARY_IMAGE_REQUIRED:
      "Select exactly one primary image.",

    PRODUCT_CATEGORY_INACTIVE:
      "The selected category is inactive.",

    PRODUCT_PARENT_CATEGORY_INACTIVE:
      "The parent category is inactive.",

    PRODUCT_COLLECTION_INVALID:
      "Check the selected collections.",

    PRODUCT_HAS_ACTIVE_UPLOADS:
      "An image upload is still pending.",

    PRODUCT_IMAGE_CLEANUP_PENDING:
      "Image cleanup is pending. Try again after recovery.",

    PRODUCT_IMAGE_MISSING:
      "A stored product image is missing.",

    PRODUCT_PUBLISH_CONFLICT:
      "The product changed during publishing. Reload and retry.",

    PRODUCT_UPDATE_CONFLICT:
      "The product changed. Reload before continuing.",

    INVALID_PRODUCT_TRANSITION:
      "This action is not allowed for the current product status.",

    PRODUCT_ARCHIVED:
      "This product is archived.",

    PRODUCT_SKU_EXISTS:
      "This SKU is already in use.",

    PRODUCT_SLUG_EXISTS:
      "This product slug is already in use.",

    INVALID_PRODUCT_INPUT:
      "Check the product information."
  };

  if (isUncertainLifecycleError(error)) {
    return "The operation result could not be confirmed. Reload the product before taking another action.";
  }

  return messages[code] ||
    "Unable to complete the product operation.";
}
