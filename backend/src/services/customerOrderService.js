const {
  resolveOrderImages
} = require("./orderImageService");

const Order = require("../models/Order");
const CatalogError = require("../utils/catalogError");
const validation = require("../validators/customerOrderValidation");

function fail(status, code, message) {
  throw new CatalogError(status, code, message);
}

function parse(schema, input) {
  const result = schema.safeParse(input);

  if (!result.success) {
    fail(
      400,
      "INVALID_ORDER_INPUT",
      "Invalid order information"
    );
  }

  return result.data;
}

function requireCustomerId(customerId) {
  const result = validation.objectId.safeParse(
    String(customerId ?? "")
  );

  if (!result.success) {
    fail(
      401,
      "CUSTOMER_AUTH_REQUIRED",
      "Customer authentication required"
    );
  }

  return result.data;
}

function safeTrackingUrl(value) {
  if (typeof value !== "string" || value.length > 500) {
    return null;
  }

  try {
    const url = new URL(value);

    return url.protocol === "https:" &&
      !url.username &&
      !url.password &&
      Boolean(url.hostname)
      ? url.href
      : null;
  } catch {
    return null;
  }
}

function presentOrderImage(image) {
  if (
    !image ||
    typeof image.url !== "string" ||
    image.url.length > 8192
  ) {
    return null;
  }

  try {
    const url = new URL(image.url);

    if (
      url.protocol !== "https:" ||
      url.username ||
      url.password ||
      !url.hostname
    ) {
      return null;
    }

    return {
      url: url.href,
      altText:
        typeof image.altText === "string"
          ? image.altText.slice(0, 200)
          : ""
    };
  } catch {
    return null;
  }
}

async function withOrderImages(orders) {
  try {
    return await resolveOrderImages(orders);
  } catch {
    // Image enrichment must not prevent customers
    // from viewing their order history.
    return orders.map(order => ({
      ...order,
      items: (order.items || []).map(item => ({
        ...item,
        image: null
      }))
    }));
  }
}

function presentItem(item) {
  return {
    productId: String(item.productId),
    variantId: item.variantId
      ? String(item.variantId)
      : null,
    name: item.name,
    brandName: item.brandName,
    sku: item.sku,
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
      : [],
    netQuantity: item.netQuantity,
    quantity: item.quantity,
    unitPrice: item.unitPrice,
    mrp: item.mrp,
    lineTotal: item.lineTotal,
    image: presentOrderImage(item.image)
  };
}

function presentAddress(address = {}) {
  return {
    recipientName: address.recipientName,
    phoneNumber: address.phoneNumber,
    alternatePhoneNumber: address.alternatePhoneNumber,
    addressLine1: address.addressLine1,
    addressLine2: address.addressLine2,
    landmark: address.landmark,
    city: address.city,
    state: address.state,
    pincode: address.pincode,
    country: address.country
  };
}

function presentSummary(order) {
  return {
    id: String(order._id),
    orderNumber: order.orderNumber,
    status: order.status,
    paymentStatus: order.paymentStatus,
    subtotal: order.subtotal,
    shippingCharge: order.shippingCharge,
    totalPayable: order.totalPayable,
    currency: order.currency,
    confirmedAt: order.confirmedAt,
    createdAt: order.createdAt,
    itemCount: (order.items || []).reduce(
      (sum, item) => sum + item.quantity,
      0
    ),
    items: (order.items || []).map(presentItem)
  };
}

function presentDetails(order) {
  const shipment = order.shipment || {};

  return {
    ...presentSummary(order),

    deliveryAddress: presentAddress(
      order.deliveryAddress || {}
    ),

    shipment: {
      courier: shipment.courier || null,
      awbNumber: shipment.awbNumber || null,
      trackingUrl: safeTrackingUrl(shipment.trackingUrl),
      shippedAt: shipment.shippedAt || null,
      deliveredAt: shipment.deliveredAt || null
    },

    timeline: [
      {
        to: "confirmed",
        changedAt: order.confirmedAt
      },
      ...(order.fulfillmentHistory || []).map(event => ({
        to: event.to,
        changedAt: event.changedAt
      }))
    ]
  };
}

async function listOrders(customerId, input = {}) {
  const ownerId = requireCustomerId(customerId);
  const query = parse(validation.listSchema, input);

  const filter = {
    customerId: ownerId
  };

  const [orders, total] = await Promise.all([
    Order.find(filter)
      .select(
        "orderNumber status paymentStatus subtotal " +
        "shippingCharge totalPayable currency " +
        "confirmedAt createdAt items"
      )
      .sort({ createdAt: -1, _id: -1 })
      .skip((query.page - 1) * query.limit)
      .limit(query.limit)
      .maxTimeMS(10000)
      .lean(),

    Order.countDocuments(filter)
      .maxTimeMS(10000)
  ]);

  const enrichedOrders = await withOrderImages(orders);

  return {
    items: enrichedOrders.map(presentSummary),

    pagination: {
      page: query.page,
      limit: query.limit,
      total,
      totalPages: Math.ceil(total / query.limit)
    }
  };
}

async function getOrder(customerId, id) {
  const ownerId = requireCustomerId(customerId);

  parse(validation.objectId, id);

  const order = await Order.findOne({
    _id: id,
    customerId: ownerId
  })
    .select(
      "orderNumber status paymentStatus subtotal " +
      "shippingCharge totalPayable currency " +
      "confirmedAt createdAt items deliveryAddress " +
      "shipment fulfillmentHistory.to " +
      "fulfillmentHistory.changedAt"
    )
    .maxTimeMS(10000)
    .lean();

  if (!order) {
    fail(
      404,
      "ORDER_NOT_FOUND",
      "Order not found"
    );
  }

  const [enrichedOrder] = await withOrderImages([order]);

  return presentDetails(enrichedOrder);
}

module.exports = {
  listOrders,
  getOrder,
  presentSummary,
  presentDetails,
  safeTrackingUrl
};
