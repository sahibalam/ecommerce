const { z } = require("zod");

const {
  objectId
} = require("./variantValidation");

const reservationKey = z.string()
  .trim()
  .min(8)
  .max(150)
  .regex(/^[A-Za-z0-9:_-]+$/);

const reserveInput = z.object({
  productId: objectId,
  variantId: objectId.nullable().optional(),
  reservationKey,
  quantity: z.number()
    .int()
    .min(1)
    .max(100000000)
}).strict();

const finalizeInput = z.object({
  reservationKey
}).strict();

function getReservationDuration(
  value = process.env.INVENTORY_RESERVATION_TTL_SECONDS
) {
  if (value === undefined) return 900;

  if (!/^[0-9]+$/.test(String(value))) {
    throw new Error("Invalid reservation duration");
  }

  const seconds = Number(value);

  if (
    !Number.isSafeInteger(seconds) ||
    seconds < 60 ||
    seconds > 3600
  ) {
    throw new Error("Invalid reservation duration");
  }

  return seconds;
}

module.exports = {
  reserveInput,
  finalizeInput,
  getReservationDuration
};
