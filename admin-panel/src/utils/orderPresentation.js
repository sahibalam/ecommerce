export const orderStatuses = [
  "confirmed",
  "processing",
  "packed",
  "shipped",
  "delivered",
  "cancelled"
];

export function money(value) {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR"
  }).format(value / 100);
}

export function statusLabel(value) {
  if (!value) return "-";
  return value.charAt(0).toUpperCase() + value.slice(1);
}

export function dateLabel(value) {
  if (!value) return "-";

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) return "-";

  return date.toLocaleString("en-IN");
}

export function safeTrackingUrl(value) {
  try {
    const url = new URL(value);

    return url.protocol === "https:" &&
      !url.username &&
      !url.password
      ? url.href
      : null;
  } catch {
    return null;
  }
}

export function buildStatusInput(order, note, shipment) {
  if (!order.nextStatus ||
      !Number.isSafeInteger(order.version) ||
      order.version < 0) {
    throw new Error("Reload order before updating.");
  }

  const input = {
    status: order.nextStatus,
    version: order.version,
    note: note.trim()
  };

  if (input.note.length > 500) {
    throw new Error("Note is too long.");
  }

  if (input.status === "shipped") {
    const courier = shipment.courier.trim();
    const awbNumber = shipment.awbNumber.trim();
    const trackingUrl = shipment.trackingUrl.trim();

    if (courier.length < 2 || courier.length > 100) {
      throw new Error("Enter a valid courier name.");
    }

    if (!/^[a-zA-Z0-9_-]{2,100}$/.test(awbNumber)) {
      throw new Error("Enter a valid AWB number.");
    }

    if (trackingUrl &&
        (!safeTrackingUrl(trackingUrl) ||
          trackingUrl.length > 500)) {
      throw new Error("Tracking URL must use HTTPS.");
    }

    input.shipment = {
      courier,
      awbNumber,
      ...(trackingUrl ? { trackingUrl } : {})
    };
  }

  return input;
}
