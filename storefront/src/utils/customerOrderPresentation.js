export const ORDER_STATUSES = Object.freeze([
  "confirmed",
  "processing",
  "packed",
  "shipped",
  "delivered",
  "cancelled"
]);

export const ORDER_PROGRESS = Object.freeze([
  "confirmed",
  "processing",
  "packed",
  "shipped",
  "delivered"
]);

const STATUS_LABELS = Object.freeze({
  confirmed: "Confirmed",
  processing: "Processing",
  packed: "Packed",
  shipped: "Shipped",
  delivered: "Delivered",
  cancelled: "Cancelled"
});

export function isOrderId(value) {
  return typeof value === "string" &&
    /^[a-f0-9]{24}$/i.test(value);
}

export function orderStatusLabel(status) {
  return ORDER_STATUSES.includes(status)
    ? STATUS_LABELS[status]
    : "Unknown status";
}

export function paymentStatusLabel(status) {
  if (status === "paid") return "Paid";
  if (status === "refunded") return "Refunded";

  return "Unknown payment status";
}

export function formatOrderMoney(
  amount,
  currency = "INR"
) {
  if (
    !Number.isSafeInteger(amount) ||
    amount < 0 ||
    currency !== "INR"
  ) {
    return "—";
  }

  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency,
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  }).format(amount / 100);
}

export function formatOrderDate(value) {
  if (!value) return "—";

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return "—";
  }

  return new Intl.DateTimeFormat("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "Asia/Kolkata"
  }).format(date);
}

export function formatOrderDateTime(value) {
  if (!value) return "—";

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return "—";
  }

  return new Intl.DateTimeFormat("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
    timeZone: "Asia/Kolkata"
  }).format(date);
}

export function safeTrackingUrl(value) {
  if (
    typeof value !== "string" ||
    value.length > 500
  ) {
    return null;
  }

  try {
    const url = new URL(value);

    if (
      url.protocol !== "https:" ||
      url.username ||
      url.password
    ) {
      return null;
    }

    return url.href;
  } catch {
    return null;
  }
}

export function buildOrderTimeline(order) {
  const history = Array.isArray(order?.timeline)
    ? order.timeline
    : [];

  const currentIndex = ORDER_PROGRESS.indexOf(
    order?.status
  );

  const cancelled = order?.status === "cancelled";

  const steps = ORDER_PROGRESS.map((status, index) => {
    const event = history.find(
      entry => entry?.to === status
    );

    let state = "pending";

    if (cancelled) {
      if (event) state = "completed";
    } else if (currentIndex >= 0) {
      if (index < currentIndex) {
        state = "completed";
      } else if (index === currentIndex) {
        state = status === "delivered"
          ? "completed"
          : "current";
      }
    }

    return {
      status,
      label: orderStatusLabel(status),
      state,
      changedAt: event?.changedAt || null
    };
  });

  if (cancelled) {
    const event = history.find(
      entry => entry?.to === "cancelled"
    );

    return [
      ...steps.filter(
        step => step.state === "completed"
      ),
      {
        status: "cancelled",
        label: "Cancelled",
        state: "cancelled",
        changedAt: event?.changedAt || null
      }
    ];
  }

  return steps;
}

export function customerOrderError(error) {
  const status = error?.response?.status;

  if (status === 401) {
    return "Your session has expired. Please sign in again.";
  }

  if (status === 403) {
    return "Unable to access your orders.";
  }

  if (status === 404) {
    return "This order could not be found.";
  }

  if (status === 400) {
    return "Invalid order request.";
  }

  if (status === 429) {
    return "Too many requests. Please try again shortly.";
  }

  return "Unable to load your orders. Please try again.";
}
