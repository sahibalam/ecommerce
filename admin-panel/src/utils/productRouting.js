export function isProductId(id) {
  return typeof id === "string" &&
    /^[a-f0-9]{24}$/i.test(id);
}

export function productEditPath(id) {
  if (!isProductId(id)) {
    throw new Error("Invalid product ID");
  }

  return `/products/${id.toLowerCase()}/edit`;
}

export function canEditProduct(product) {
  return Boolean(
    product &&
    isProductId(product._id) &&
    product.status === "draft"
  );
}

export function validateLoadedProduct(product, id) {
  if (
    !isProductId(id) ||
    !product ||
    !isProductId(product._id) ||
    product._id.toLowerCase() !== id.toLowerCase()
  ) {
    throw new Error("Invalid product response");
  }

  if (
    !["draft", "published", "archived"]
      .includes(product.status)
  ) {
    throw new Error("Invalid product status");
  }

  return product;
}

export function buildProductListQuery({
  search = "",
  status = "all",
  page = 1
} = {}) {
  if (!["all", "draft", "published", "archived"]
    .includes(status)) {
    throw new Error("Invalid product status filter");
  }

  if (!Number.isInteger(page) || page < 1 || page > 10000) {
    throw new Error("Invalid page");
  }

  return {
    search: String(search).trim().slice(0, 100),
    status,
    page,
    limit: 20,
    sortBy: "createdAt",
    sortOrder: "desc"
  };
}

export function getProductLoadError(error) {
  if (error?.response?.status === 404) {
    return "This product no longer exists.";
  }

  if (error?.response?.status === 403) {
    return "You do not have permission to access this product.";
  }

  return "Unable to load product information. Please retry.";
}
