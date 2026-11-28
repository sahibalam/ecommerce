export function getReferenceId(value) {
  return typeof value === "string"
    ? value
    : value?._id ?? "";
}

export async function loadAllCatalogItems(
  listCatalog,
  type,
  signal
) {
  const items = [];
  const seen = new Set();

  for (let page = 1; page <= 10000; page++) {
    signal?.throwIfAborted();

    const result = await listCatalog(
      type,
      {
        page,
        limit: 100,
        sortBy: "name",
        sortOrder: "asc"
      },
      signal
    );

    if (
      !Array.isArray(result?.items) ||
      !Number.isInteger(result?.pagination?.totalPages) ||
      result.pagination.totalPages < 0
    ) {
      throw new Error("Invalid catalog response.");
    }

    for (const item of result.items) {
      if (!item?._id || seen.has(item._id)) {
        throw new Error(
          "Catalog changed during loading. Please retry."
        );
      }

      seen.add(item._id);
      items.push(item);
    }

    if (page >= result.pagination.totalPages) {
      return items;
    }
  }

  throw new Error("Catalog exceeds loading limit.");
}

export function buildCategoryOptions(categories) {
  const lookup = new Map(
    categories.map(item => [item._id, item])
  );

  return categories.map(category => {
    const parentId = getReferenceId(category.parentId);
    const parent = lookup.get(parentId);

    const active =
      category.isActive === true &&
      (!parentId || parent?.isActive === true);

    const label = parent
      ? `${parent.name} / ${category.name}`
      : category.name;

    return {
      value: category._id,
      label: active ? label : `${label} (Inactive)`,
      active
    };
  }).sort((a, b) => a.label.localeCompare(b.label));
}

export function toggleCollection(ids, id, checked) {
  if (!checked) {
    return ids.filter(value => value !== id);
  }

  if (ids.includes(id)) return ids;

  if (ids.length >= 50) {
    throw new Error("Select a maximum of 50 collections.");
  }

  return [...ids, id];
}
