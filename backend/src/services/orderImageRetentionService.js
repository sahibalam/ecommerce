const Order = require("../models/Order");

const Hold = require("../models/CheckoutReservation");

async function findImageRetentionReason(key, session) {
  if (
    typeof key !== "string" ||
    !/^products\/[a-f0-9]{24}\/[a-f0-9]{24}\.webp$/.test(key)
  ) {
    throw new Error("Invalid historical image key");
  }

  if (!session) {
    throw new Error("Catalog transaction required");
  }

  const purchased = await Order.exists({
    "items.imageSnapshot.key": key
  }).session(session);

  if (purchased) {
    return "IMAGE_RETAINED_FOR_ORDER";
  }

  // Reserved holds remain protected even when their
  // timestamp has expired, until reconciliation finishes.
  const reserved = await Hold.exists({
    status: "reserved",
    "snapshot.items.imageSnapshot.key": key
  }).session(session);

  if (reserved) {
    return "IMAGE_RESERVED_FOR_CHECKOUT";
  }

  return null;
}

module.exports = {
  findImageRetentionReason
};
