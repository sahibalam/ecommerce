const Order = require("../models/Order");

const crmHooks = require("./botclapCustomerBusinessHooks");
const CatalogError = require("../utils/catalogError");
const validation = require("../validators/orderValidation");

const {
  canTransition,
  nextStatus
} = require("./orderLifecycle");

function fail(status, code, message) {
  throw new CatalogError(status, code, message);
}

function parse(schema, input) {
  const result = schema.safeParse(input);

  if (!result.success) {
    fail(400, "INVALID_ORDER_INPUT", "Invalid order information");
  }

  return result.data;
}

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function presentSummary(order) {
  return {
    id: String(order._id),
    orderNumber: order.orderNumber,
    customerType: order.customerId ? "registered" : "guest",
    email: order.email,
    recipientName: order.deliveryAddress?.recipientName || "",
    itemCount: order.items.reduce(
      (sum, item) => sum + item.quantity, 0
    ),
    subtotal: order.subtotal,
    shippingCharge: order.shippingCharge,
    totalPayable: order.totalPayable,
    currency: order.currency,
    status: order.status,
    paymentStatus: order.paymentStatus,
    confirmedAt: order.confirmedAt,
    createdAt: order.createdAt,
    updatedAt: order.updatedAt,
    version: order.__v ?? 0
  };
}

function presentDetails(order) {
  const shipment = order.shipment || {};

  return {
    ...presentSummary(order),
    deliveryAddress: order.deliveryAddress,
    items: order.items.map(item => ({
      productId: String(item.productId),
      variantId: item.variantId
        ? String(item.variantId)
        : null,
      name: item.name,
      brandName: item.brandName,
      sku: item.sku,
      options: item.options || [],
      netQuantity: item.netQuantity,
      quantity: item.quantity,
      unitPrice: item.unitPrice,
      mrp: item.mrp,
      lineTotal: item.lineTotal
    })),
    payment: {
      provider: "razorpay",
      orderId: order.razorpayOrderId,
      paymentId: order.razorpayPaymentId
    },
    shipment: {
      courier: shipment.courier || null,
      awbNumber: shipment.awbNumber || null,
      trackingUrl: shipment.trackingUrl || null,
      shippedAt: shipment.shippedAt || null,
      deliveredAt: shipment.deliveredAt || null
    },
    timeline: [
      {
        from: null,
        to: "confirmed",
        changedAt: order.confirmedAt
      },
      ...(order.fulfillmentHistory || []).map(event => ({
        from: event.from,
        to: event.to,
        note: event.note,
        adminId: String(event.adminId),
        changedAt: event.changedAt
      }))
    ],
    nextStatus: order.paymentStatus === "paid"
      ? nextStatus(order.status)
      : null
  };
}

async function listOrders(input) {
  const query = parse(validation.listSchema, input);
  const filter = {};

  if (query.status) filter.status = query.status;

  if (query.customerType === "guest") {
    filter.customerId = null;
  }

  if (query.customerType === "registered") {
    filter.customerId = { $ne: null };
  }

  if (query.search) {
    const regex = new RegExp(
      escapeRegex(query.search), "i"
    );

    filter.$or = [
      { orderNumber: regex },
      { email: regex }
    ];
  }

  const [orders, total] = await Promise.all([
    Order.find(filter)
      .sort({ createdAt: -1, _id: -1 })
      .skip((query.page - 1) * query.limit)
      .limit(query.limit)
      .maxTimeMS(10000)
      .lean(),
    Order.countDocuments(filter).maxTimeMS(10000)
  ]);

  return {
    items: orders.map(presentSummary),
    pagination: {
      page: query.page,
      limit: query.limit,
      total,
      totalPages: Math.ceil(total / query.limit)
    }
  };
}

async function getOrder(id) {
  parse(validation.objectId, id);

  const order = await Order.findById(id).lean();

  if (!order) {
    fail(404, "ORDER_NOT_FOUND", "Order not found");
  }

  return presentDetails(order);
}

async function updateStatus(adminId, id, input) {
  parse(validation.objectId, id);
  parse(validation.objectId, String(adminId));

  const data = parse(
    validation.transitionSchema, input
  );

  const order = await Order.findById(id);

  if (!order) {
    fail(404, "ORDER_NOT_FOUND", "Order not found");
  }

  if (order.__v !== data.version) {
    fail(409, "ORDER_VERSION_CONFLICT",
      "Order changed. Reload before updating.");
  }

  if (order.paymentStatus !== "paid") {
    fail(409, "ORDER_NOT_PAID",
      "Only paid orders can be processed");
  }

  if (!canTransition(order.status, data.status)) {
    fail(409, "INVALID_ORDER_TRANSITION",
      "Order status transition is not permitted");
  }

  const previous = order.status;
  const now = new Date();

  order.status = data.status;

  if (data.status === "shipped") {
    order.shipment = {
      ...data.shipment,
      shippedAt: now,
      deliveredAt: null
    };
  }

  if (data.status === "delivered") {
    if (!order.shipment?.shippedAt) {
      fail(409, "SHIPMENT_MISSING",
        "Shipment information unavailable");
    }

    order.shipment.deliveredAt = now;
  }

  order.fulfillmentHistory.push({
    from: previous,
    to: data.status,
    adminId,
    note: data.note || "",
    changedAt: now
  });

  try {
    await order.save();
  } catch (error) {
    if (error.name === "VersionError") {
      fail(409, "ORDER_VERSION_CONFLICT",
        "Order changed. Reload before updating.");
    }

    throw error;
  }

  if (order.status === "cancelled") {
    await crmHooks.afterCancellation(order);
  }

  if (["shipped", "delivered"].includes(order.status)) {
    await require("./botclapOrderEventHooks").record(order, ["order." + order.status]);
  }

  return presentDetails(order.toObject());
}

module.exports = {
  listOrders,
  getOrder,
  updateStatus,
  presentSummary,
  presentDetails
};
