export const SORT_OPTIONS = Object.freeze([
  { value: "newest", label: "Newest first" },
  { value: "price-asc", label: "Price: Low to high" },
  { value: "price-desc", label: "Price: High to low" },
  { value: "name-asc", label: "Name: A to Z" },
  { value: "name-desc", label: "Name: Z to A" }
]);

export const BOOLEAN_FILTERS = Object.freeze([
  { key: "inStock", label: "In stock only" },
  { key: "featured", label: "Featured products" },
  { key: "bestSeller", label: "Best sellers" },
  { key: "newArrival", label: "New arrivals" }
]);

export function validSlug(value) {
  return typeof value === "string" &&
    value.length >= 2 &&
    value.length <= 220 &&
    /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value);
}

export function rupeesToPaise(value) {
  const text = String(value ?? "").trim();

  if (!text) return undefined;

  if (!/^\d{1,8}(?:\.\d{1,2})?$/.test(text)) {
    throw new Error("Enter a valid price with up to two decimal places.");
  }

  const [whole, fraction = ""] = text.split(".");
  const amount = Number(whole) * 100 +
    Number(fraction.padEnd(2, "0"));

  if (!Number.isSafeInteger(amount) || amount > 1000000000) {
    throw new Error("Price exceeds the supported limit.");
  }

  return amount;
}

export function readShopFilters(params, type = "all", slug) {
  const filters = {
    search: (params.get("q") || "").trim().slice(0, 100),
    category: "",
    collection: "",
    minPrice: "",
    maxPrice: "",
    sort: "newest",
    page: 1
  };

  for (const key of ["category", "collection"]) {
    const value = params.get(key);
    if (validSlug(value)) filters[key] = value;
  }

  if (type === "category") {
    filters.category = validSlug(slug) ? slug : "";
  }

  if (type === "collection") {
    filters.collection = validSlug(slug) ? slug : "";
  }

  for (const { key } of BOOLEAN_FILTERS) {
    filters[key] = params.get(key) === "true";
  }

  for (const key of ["minPrice", "maxPrice"]) {
    const value = params.get(key) || "";

    try {
      if (rupeesToPaise(value) !== undefined) {
        filters[key] = value.trim();
      }
    } catch {
      filters[key] = "";
    }
  }

  const min = rupeesToPaise(filters.minPrice);
  const max = rupeesToPaise(filters.maxPrice);

  if (min !== undefined && max !== undefined && min > max) {
    filters.minPrice = "";
    filters.maxPrice = "";
  }

  const sort = params.get("sort");

  if (SORT_OPTIONS.some(option => option.value === sort)) {
    filters.sort = sort;
  }

  const rawPage = params.get("page") || "1";

  if (/^\d{1,4}$/.test(rawPage)) {
    const page = Number(rawPage);
    if (page >= 1 && page <= 1000) filters.page = page;
  }

  return filters;
}

export function buildProductQuery(filters) {
  const query = {
    page: filters.page,
    limit: 20,
    sort: filters.sort
  };

  for (const key of ["search", "category", "collection"]) {
    if (filters[key]) query[key] = filters[key];
  }

  for (const { key } of BOOLEAN_FILTERS) {
    if (filters[key] === true) query[key] = true;
  }

  const min = rupeesToPaise(filters.minPrice);
  const max = rupeesToPaise(filters.maxPrice);

  if (min !== undefined && max !== undefined && min > max) {
    throw new Error("Minimum price cannot exceed maximum price.");
  }

  if (min !== undefined) query.minPrice = min;
  if (max !== undefined) query.maxPrice = max;

  return query;
}

export function buildShopParams(filters) {
  const params = new URLSearchParams();

  if (filters.search) params.set("q", filters.search);

  for (const key of [
    "category", "collection", "minPrice", "maxPrice"
  ]) {
    if (filters[key] !== "" && filters[key] !== undefined) {
      params.set(key, String(filters[key]));
    }
  }

  for (const { key } of BOOLEAN_FILTERS) {
    if (filters[key] === true) params.set(key, "true");
  }

  if (filters.sort && filters.sort !== "newest") {
    params.set("sort", filters.sort);
  }

  if (filters.page > 1) {
    params.set("page", String(filters.page));
  }

  return params;
}

export function getActiveFilters(filters, categories = [], collections = []) {
  const items = [];

  if (filters.search) {
    items.push({ key: "search", label: `Search: ${filters.search}` });
  }

  for (const [key, options] of [
    ["category", categories],
    ["collection", collections]
  ]) {
    if (filters[key]) {
      const item = options.find(option => option.slug === filters[key]);

      items.push({
        key,
        label: item?.name || filters[key].replaceAll("-", " ")
      });
    }
  }

  if (filters.minPrice !== "") {
    items.push({ key: "minPrice", label: `Min ₹${filters.minPrice}` });
  }

  if (filters.maxPrice !== "") {
    items.push({ key: "maxPrice", label: `Max ₹${filters.maxPrice}` });
  }

  for (const { key, label } of BOOLEAN_FILTERS) {
    if (filters[key]) items.push({ key, label });
  }

  return items;
}

export function removeShopFilter(filters, key) {
  const boolean = BOOLEAN_FILTERS.some(item => item.key === key);

  return {
    ...filters,
    [key]: boolean ? false : "",
    page: 1
  };
}
