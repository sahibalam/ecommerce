export function generateSlug(name) {
  return name
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

export function getParentId(item) {
  if (!item?.parentId) return "";

  return typeof item.parentId === "object"
    ? item.parentId._id
    : item.parentId;
}

export function createCatalogForm(item = null) {
  return {
    name: item?.name ?? "",
    slug: item?.slug ?? "",
    description: item?.description ?? "",
    parentId: getParentId(item),
    isActive: item?.isActive ?? true,
    isFeatured: item?.isFeatured ?? false,
    displayOrder: String(item?.displayOrder ?? 0),
    seoTitle: item?.seoTitle ?? "",
    seoDescription: item?.seoDescription ?? ""
  };
}

export function validateCatalogForm(form, customSlug) {
  const name = form.name.trim();

  if (name.length < 2 || name.length > 100) {
    return "Name must contain 2 to 100 characters.";
  }

  const slug = customSlug
    ? form.slug.trim().toLowerCase()
    : generateSlug(name);

  if (
    slug.length < 2 ||
    slug.length > 120 ||
    !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)
  ) {
    return "Enter a valid English URL slug.";
  }

  if (form.description.trim().length > 2000) {
    return "Description cannot exceed 2000 characters.";
  }

  if (
    !/^[0-9]+$/.test(form.displayOrder) ||
    Number(form.displayOrder) > 100000
  ) {
    return "Display order must be an integer from 0 to 100000.";
  }

  if (form.seoTitle.trim().length > 70) {
    return "SEO title cannot exceed 70 characters.";
  }

  if (form.seoDescription.trim().length > 160) {
    return "SEO description cannot exceed 160 characters.";
  }

  return "";
}

export function buildCatalogPayload(type, form, customSlug) {
  const payload = {
    name: form.name.trim(),
    description: form.description.trim(),
    isActive: form.isActive,
    displayOrder: Number(form.displayOrder),
    seoTitle: form.seoTitle.trim(),
    seoDescription: form.seoDescription.trim()
  };

  if (customSlug) {
    payload.slug = form.slug.trim().toLowerCase();
  }

  if (type === "categories") {
    payload.parentId = form.parentId || null;
  } else if (type === "collections") {
    payload.isFeatured = form.isFeatured;
  } else {
    throw new Error("Invalid catalog type");
  }

  return payload;
}

export function getCatalogError(error) {
  const code = error.response?.data?.code;

  const messages = {
    CATALOG_SLUG_EXISTS:
      "This URL slug is already in use.",

    CATEGORY_HAS_CHILDREN:
      "Move or remove the subcategories before continuing.",

    CATEGORY_SELF_PARENT:
      "A category cannot be its own parent.",

    CATEGORY_DEPTH_EXCEEDED:
      "Only two category levels are supported.",

    PARENT_CATEGORY_NOT_FOUND:
      "The selected parent category no longer exists.",

    CATALOG_NOT_FOUND:
      "This record no longer exists. Refresh the list.",

    INVALID_CATALOG_INPUT:
      "Please check the submitted information.",

    INVALID_GENERATED_SLUG:
      "Please enter a valid English URL slug.",

    CATALOG_NOT_INITIALIZED:
      "The catalog database is not initialized."
  };

  if (messages[code]) return messages[code];

  const status = error.response?.status;

  if (status === 401) {
    return "Your session is unavailable. Please sign in again.";
  }

  if (status === 403) {
    return "You do not have permission for this operation.";
  }

  if (status === 503) {
    return "The service is temporarily unavailable.";
  }

  if (!error.response) {
    return "The result could not be confirmed. Refresh the list before retrying.";
  }

  return "Unable to complete the operation. Please try again.";
}
