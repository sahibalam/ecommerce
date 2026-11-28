import {
  validateImageFile
} from "../services/productImageUpload.js";

export const MAX_PRODUCT_IMAGES = 10;

export function validateImageSelection(
  files,
  existingCount
) {
  const selected = Array.from(files ?? []);

  if (
    !Number.isInteger(existingCount) ||
    existingCount < 0 ||
    existingCount > MAX_PRODUCT_IMAGES
  ) {
    return "Invalid existing image count.";
  }

  if (!selected.length) {
    return "Select at least one image.";
  }

  if (
    selected.length + existingCount >
    MAX_PRODUCT_IMAGES
  ) {
    return "A product can contain a maximum of 10 images.";
  }

  for (const file of selected) {
    const error = validateImageFile(file);

    if (error) {
      return `${file?.name || "Image"}: ${error}`;
    }
  }

  return "";
}

export function sortProductImages(images) {
  return [...images].sort(
    (a, b) =>
      (a.displayOrder ?? 0) -
      (b.displayOrder ?? 0)
  );
}

export function moveImage(images, imageId, direction) {
  if (![-1, 1].includes(direction)) {
    throw new Error("Invalid image movement.");
  }

  const ordered = sortProductImages(images);

  const index = ordered.findIndex(
    image => image._id === imageId
  );

  if (index < 0) {
    throw new Error("Image not found.");
  }

  const target = index + direction;

  if (target < 0 || target >= ordered.length) {
    return ordered.map(image => image._id);
  }

  [ordered[index], ordered[target]] =
    [ordered[target], ordered[index]];

  return ordered.map(image => image._id);
}

export function validateAltText(value) {
  if (
    typeof value !== "string" ||
    value.trim().length > 200
  ) {
    return "Alt text cannot exceed 200 characters.";
  }

  return "";
}

export function previewRefreshDelay(expiresIn) {
  if (
    !Number.isFinite(expiresIn) ||
    expiresIn <= 0
  ) {
    return 60000;
  }

  return Math.max(
    1000,
    Math.min(
      expiresIn * 800,
      2147483647
    )
  );
}

export function getImageError(error) {
  const original = error?.cause ?? error;
  const code = original?.response?.data?.code;

  const messages = {
    PRODUCT_IMAGE_LIMIT:
      "Maximum 10 product images allowed.",

    INVALID_PRODUCT_IMAGE:
      "The image could not be verified. Select a valid image.",

    INVALID_IMAGE_REQUEST:
      "Check the selected image information.",

    IMAGE_UPLOAD_EXPIRED:
      "The upload permission expired.",

    IMAGE_UPLOAD_NOT_PENDING:
      "This upload is no longer pending.",

    IMAGE_UPLOAD_NOT_FOUND:
      "The upload session could not be found.",

    PRODUCT_UNPUBLISH_REQUIRED:
      "Unpublish the product before modifying images.",

    PRODUCT_ARCHIVED:
      "Archived products cannot be modified.",

    IMAGE_UPDATE_CONFLICT:
      "The product changed. Refresh the image gallery.",

    PRODUCT_IMAGE_ORDER_CONFLICT:
      "Image order changed. Refresh and try again.",

    PRODUCT_IMAGE_NOT_FOUND:
      "This image no longer exists.",

    STORAGE_DISABLED:
      "Image storage is not configured.",

    IMAGE_OPERATION_UNAVAILABLE:
      "Image management is temporarily unavailable."
  };

  if (messages[code]) return messages[code];

  if (error?.stage === "verifying") {
    return "Image confirmation could not be completed. Do not upload the same image again until its status is checked.";
  }

  return "Unable to complete the image operation. Refresh the gallery before retrying.";
}
