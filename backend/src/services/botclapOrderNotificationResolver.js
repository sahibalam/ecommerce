"use strict";
const TYPES = new Set(["order.confirmed","payment.confirmed","order.shipped","order.delivered"]);
function text(v, max=100) {
  if(typeof v!=="string" || !v.trim() || v.length>max || /[\x00-\x1f\x7f]/.test(v)) throw Error("INVALID_NOTIFICATION_VALUE");
  return v.trim();
}
function safeTrackingUrl(value) {
  if (
    typeof value !== "string" ||
    !value ||
    value.length > 500 ||
    /[\x00-\x20\x7f]/.test(value)
  ) return null;

  try {
    const url = new URL(value);

    if (
      url.protocol !== "https:" ||
      url.username ||
      url.password ||
      !url.hostname ||
      url.hostname === "localhost" ||
      !url.hostname.includes(".") ||
      /^[\d.]+$/.test(url.hostname) ||
      url.hostname.endsWith(".local")
    ) return null;

    return url.href.length <= 500
      ? url.href
      : null;

  } catch {
    return null;
  }
}

function resolveNotification(event, order, customer, authorized=false) {
  if(authorized!==true || !TYPES.has(event?.eventType) || !order || String(order._id)!==String(event.entityId) || order.paymentStatus!=="paid" || order.status==="cancelled") return null;
  if(!customer || customer.isActive!==true || customer.role!=="customer" || String(customer._id)!==String(order.customerId)) return null;
  const phone=customer.phoneNumber;

  // Controlled notification testing: fail closed.
  if (process.env.BOTCLAP_NOTIFICATION_TEST_MODE !== "false") {
    const allowedPhone =
      process.env.BOTCLAP_NOTIFICATION_TEST_RECIPIENT || "";

    if (
      process.env.BOTCLAP_NOTIFICATION_TEST_MODE !== "true" ||
      !/^91[6-9]\d{9}$/.test(allowedPhone) ||
      phone !== "+" + allowedPhone
    ) return null;
  }
  const verifiedAt=new Date(customer.phoneVerifiedAt || 0).getTime();
  if(!/^\+91[6-9]\d{9}$/.test(phone || "") || customer.verifiedPhoneNumber!==phone || !verifiedAt || verifiedAt>Date.now() || !Number.isFinite(verifiedAt) || order.deliveryAddress?.phoneNumber!==phone) return null;
  if (!require("./botclapOrderUpdatePermission").copyOrderUpdatePermission(order.whatsappOrderUpdates).allowed) return null;
  if(event.eventType==="order.shipped" && order.status!=="shipped") return null;
  if(event.eventType==="order.delivered" && order.status!=="delivered") return null;
  if(!Number.isSafeInteger(order.totalPayable) || order.totalPayable<0 || order.currency!=="INR") return null;
  const values={customerName:text(order.deliveryAddress.recipientName),orderNumber:text(order.orderNumber),orderAmount:"INR "+(BigInt(order.totalPayable)/100n)+"."+String(BigInt(order.totalPayable)%100n).padStart(2,"0")};
  if(event.eventType==="order.shipped") {values.courier=text(order.shipment?.courier);values.awbNumber=text(order.shipment?.awbNumber);

    const trackingUrl = safeTrackingUrl(
      order.shipment?.trackingUrl
    );

    if (trackingUrl) {
      values.trackingUrl = trackingUrl;
    }
  }
  return {eventType:event.eventType,recipient:phone.slice(1),values};
}
module.exports={resolveNotification,safeTrackingUrl};
