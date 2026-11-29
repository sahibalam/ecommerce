import client from "../api/customerApiClient";

import { normalizeCustomerOrderImage } from "../utils/customerOrderImage.js";

import {
  isOrderId,
  ORDER_STATUSES,
  safeTrackingUrl
} from "../utils/customerOrderPresentation";

const BASE = "/customer/orders";

function unwrap(response) {
  if (
    response.data?.success !== true ||
    !response.data.data
  ) {
    throw new Error("Invalid order service response.");
  }

  return response.data.data;
}

function validMoney(value) {
  return Number.isSafeInteger(value) &&
    value >= 0;
}

function validDate(value) {
  return typeof value === "string" &&
    !Number.isNaN(new Date(value).getTime());
}

function readItem(item) {
  if (
    !item ||
    typeof item.name !== "string" ||
    !Number.isSafeInteger(item.quantity) ||
    item.quantity < 1 ||
    !validMoney(item.unitPrice) ||
    !validMoney(item.lineTotal)
  ) {
    throw new Error("Invalid order item.");
  }

  return {
    productId: item.productId,
    variantId: item.variantId,
    name: item.name,
    brandName: item.brandName || "",
    sku: item.sku || "",
    netQuantity: item.netQuantity || "",
    quantity: item.quantity,
    unitPrice: item.unitPrice,
    mrp: validMoney(item.mrp) ? item.mrp : null,
    lineTotal: item.lineTotal,
    image: normalizeCustomerOrderImage(item.image),
    options: Array.isArray(item.options)
      ? item.options
          .filter(option =>
            option &&
            typeof option.name === "string" &&
            typeof option.value === "string"
          )
          .map(option => ({
            name: option.name,
            value: option.value
          }))
      : []
  };
}

function readSummary(order) {
  if (
    !order ||
    !isOrderId(order.id) ||
    typeof order.orderNumber !== "string" ||
    !ORDER_STATUSES.includes(order.status) ||
    !["paid", "refunded"].includes(
      order.paymentStatus
    ) ||
    order.currency !== "INR" ||
    !validMoney(order.subtotal) ||
    !validMoney(order.shippingCharge) ||
    !validMoney(order.totalPayable) ||
    !Number.isSafeInteger(order.itemCount) ||
    order.itemCount < 1 ||
    !validDate(order.createdAt) ||
    !validDate(order.confirmedAt) ||
    !Array.isArray(order.items) ||
    order.items.length === 0
  ) {
    throw new Error("Invalid order response.");
  }

  const items = order.items.map(readItem);

  const quantity = items.reduce(
    (total, item) => total + item.quantity,
    0
  );

  if (quantity !== order.itemCount) {
    throw new Error("Invalid order item count.");
  }

  return {
    id: order.id,
    orderNumber: order.orderNumber,
    status: order.status,
    paymentStatus: order.paymentStatus,
    subtotal: order.subtotal,
    shippingCharge: order.shippingCharge,
    totalPayable: order.totalPayable,
    currency: order.currency,
    confirmedAt: order.confirmedAt,
    createdAt: order.createdAt,
    itemCount: order.itemCount,
    items
  };
}

function readDetails(order) {
  const summary = readSummary(order);

  if (
    !order.deliveryAddress ||
    typeof order.deliveryAddress !== "object" ||
    !Array.isArray(order.timeline)
  ) {
    throw new Error("Invalid order details.");
  }

  const addressFields = [
    "recipientName",
    "phoneNumber",
    "alternatePhoneNumber",
    "addressLine1",
    "addressLine2",
    "landmark",
    "city",
    "state",
    "pincode",
    "country"
  ];

  const deliveryAddress = Object.fromEntries(
    addressFields.map(field => [
      field,
      typeof order.deliveryAddress[field] === "string"
        ? order.deliveryAddress[field]
        : ""
    ])
  );

  const shipment = order.shipment || {};

  return {
    ...summary,
    deliveryAddress,
    shipment: {
      courier: shipment.courier || "",
      awbNumber: shipment.awbNumber || "",
      trackingUrl: safeTrackingUrl(
        shipment.trackingUrl
      ),
      shippedAt: validDate(shipment.shippedAt)
        ? shipment.shippedAt
        : null,
      deliveredAt: validDate(shipment.deliveredAt)
        ? shipment.deliveredAt
        : null
    },
    timeline: order.timeline
      .filter(event =>
        event &&
        ORDER_STATUSES.includes(event.to) &&
        validDate(event.changedAt)
      )
      .map(event => ({
        to: event.to,
        changedAt: event.changedAt
      }))
  };
}

export async function listCustomerOrders({
  page = 1,
  limit = 10,
  signal
} = {}) {
  if (
    !Number.isInteger(page) ||
    page < 1 ||
    page > 1000 ||
    !Number.isInteger(limit) ||
    limit < 1 ||
    limit > 50
  ) {
    throw new Error("Invalid order pagination.");
  }

  const data = unwrap(
    await client.get(BASE, {
      params: { page, limit },
      signal
    })
  );

  const pagination = data.pagination;

  if (
    !Array.isArray(data.items) ||
    !pagination ||
    pagination.page !== page ||
    pagination.limit !== limit ||
    !Number.isSafeInteger(pagination.total) ||
    pagination.total < 0 ||
    pagination.totalPages !==
      Math.ceil(pagination.total / limit) ||
    data.items.length > limit
  ) {
    throw new Error("Invalid order list response.");
  }

  const items = data.items.map(readSummary);

  if (
    new Set(items.map(item => item.id)).size !==
    items.length
  ) {
    throw new Error("Duplicate order response.");
  }

  return {
    items,
    pagination: {
      page: pagination.page,
      limit: pagination.limit,
      total: pagination.total,
      totalPages: pagination.totalPages
    }
  };
}

export async function getCustomerOrder(id, signal) {
  if (!isOrderId(id)) {
    throw new Error("Invalid order ID.");
  }

  const data = unwrap(
    await client.get(`${BASE}/${id}`, {
      signal
    })
  );

  const order = readDetails(data.order);

  if (order.id.toLowerCase() !== id.toLowerCase()) {
    throw new Error("Unexpected order response.");
  }

  return order;
}
