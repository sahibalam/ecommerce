export async function loadCatalogOptions(loader, signal) {
  const items = [];
  const seen = new Set();

  for (let page = 1; page <= 1000; page += 1) {
    if (signal?.aborted) {
      throw new Error("Catalog request cancelled");
    }

    const result = await loader({ page, limit: 100 }, signal);

    for (const item of result.items) {
      if (!seen.has(item.id)) {
        seen.add(item.id);
        items.push(item);
      }
    }

    if (page >= result.pagination.totalPages) return items;
  }

  throw new Error("Catalog exceeds the supported page limit");
}

export function orderCategories(categories) {
  const roots = categories.filter(item => !item.parentId);
  const ordered = [];
  const seen = new Set();

  for (const root of roots) {
    ordered.push({ ...root, depth: 0 });
    seen.add(root.id);

    for (const child of categories.filter(item => item.parentId === root.id)) {
      ordered.push({ ...child, depth: 1 });
      seen.add(child.id);
    }
  }

  for (const item of categories) {
    if (!seen.has(item.id)) {
      ordered.push({ ...item, depth: 0 });
    }
  }

  return ordered;
}
