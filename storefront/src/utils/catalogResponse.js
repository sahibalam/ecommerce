function requireCondition(condition, message) {
  if (!condition) {
    throw new Error(`Invalid catalog response: ${message}`);
  }
}

function validMoney(value) {
  return Number.isSafeInteger(value) && value >= 0;
}

function validId(value) {
  return typeof value === "string" &&
    /^[a-f0-9]{24}$/i.test(value);
}

function validSlug(value) {
  return typeof value === "string" &&
    /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value);
}

export function validateCatalogItem(item) {
  requireCondition(
    item &&
    validId(item.id) &&
    typeof item.name === "string" &&
    item.name.trim() &&
    validSlug(item.slug),
    "catalog item"
  );

  return item;
}

export function validateProduct(item) {
  validateCatalogItem(item);

  requireCondition(
    ["simple", "variable"].includes(item.productType),
    "product type"
  );

  requireCondition(
    item.currency === "INR",
    "currency"
  );

  requireCondition(
    typeof item.inStock === "boolean",
    "availability"
  );

  const price = item.price;

  requireCondition(
    price &&
    validMoney(price.min) &&
    validMoney(price.max) &&
    validMoney(price.minMrp) &&
    validMoney(price.maxMrp) &&
    price.min > 0 &&
    price.min <= price.max &&
    price.minMrp <= price.maxMrp &&
    price.min <= price.minMrp &&
    price.max <= price.maxMrp,
    "product price"
  );

  return item;
}

export function validateProductDetail(item) {
  validateProduct(item);

  requireCondition(
    Array.isArray(item.images) &&
    Array.isArray(item.variants),
    "product detail"
  );

  for (const variant of item.variants) {
    requireCondition(
      variant &&
      validId(variant.id) &&
      Array.isArray(variant.options) &&
      variant.options.every(option =>
        option &&
        typeof option.name === "string" &&
        option.name.trim().length > 0 &&
        typeof option.value === "string" &&
        option.value.trim().length > 0
      ) &&
      validMoney(variant.sellingPrice) &&
      validMoney(variant.mrp) &&
      variant.sellingPrice > 0 &&
      variant.sellingPrice <= variant.mrp &&
      typeof variant.inStock === "boolean",
      "variant"
    );
  }

  requireCondition(
    item.productType === "variable"
      ? item.variants.length > 0
      : item.variants.length === 0,
    "variant count"
  );

  return item;
}

export function unwrapResponse(response) {
  requireCondition(
    response?.data?.success === true &&
    response.data.data &&
    typeof response.data.data === "object",
    "response envelope"
  );

  return response.data.data;
}

export function unwrapList(response, validator) {
  const data = unwrapResponse(response);

  requireCondition(
    Array.isArray(data.items),
    "items"
  );

  const pagination = data.pagination;

  requireCondition(
    pagination &&
    Number.isSafeInteger(pagination.page) &&
    pagination.page >= 1 &&
    Number.isSafeInteger(pagination.limit) &&
    pagination.limit >= 1 &&
    Number.isSafeInteger(pagination.total) &&
    pagination.total >= 0 &&
    Number.isSafeInteger(pagination.totalPages) &&
    pagination.totalPages ===
      Math.ceil(pagination.total / pagination.limit) &&
    data.items.length <= pagination.limit,
    "pagination"
  );

  return {
    items: data.items.map(validator),
    pagination
  };
}
