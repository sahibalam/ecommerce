import apiClient from "../api/apiClient";

function getPath(type) {
  if (!["categories", "collections"].includes(type)) {
    throw new Error("Invalid catalog type");
  }

  return `/admin/${type}`;
}

export async function listCatalog(type, params = {}, signal) {
  const response = await apiClient.get(getPath(type), {
    params,
    signal
  });

  return response.data.data;
}

export async function getCatalogItem(type, id, signal) {
  const response = await apiClient.get(
    `${getPath(type)}/${id}`,
    { signal }
  );

  return response.data.data.item;
}

export async function createCatalogItem(type, payload) {
  const response = await apiClient.post(
    getPath(type),
    payload
  );

  return response.data.data.item;
}

export async function updateCatalogItem(type, id, payload) {
  const response = await apiClient.patch(
    `${getPath(type)}/${id}`,
    payload
  );

  return response.data.data.item;
}

export async function deleteCatalogItem(type, id) {
  const response = await apiClient.delete(
    `${getPath(type)}/${id}`,
    { data: {} }
  );

  return response.data.data;
}

export async function listRootCategories(signal) {
  const items = [];
  let page = 1;

  while (true) {
    const result = await listCatalog(
      "categories",
      {
        parentId: "root",
        page,
        limit: 100,
        sortBy: "name",
        sortOrder: "asc"
      },
      signal
    );

    items.push(...result.items);

    if (page >= result.pagination.totalPages) {
      return items;
    }

    page++;
  }
}
