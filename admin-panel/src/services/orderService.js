import apiClient from "../api/apiClient";

export async function listOrders(params, signal) {
  const response = await apiClient.get("/admin/orders", {
    params,
    signal
  });

  return response.data.data;
}

export async function getOrder(id, signal) {
  const response = await apiClient.get(
    `/admin/orders/${id}`,
    { signal }
  );

  return response.data.data.order;
}

export async function updateOrderStatus(id, input) {
  const response = await apiClient.patch(
    `/admin/orders/${id}/status`,
    input
  );

  return response.data.data.order;
}
