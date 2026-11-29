const { z } = require("zod");

const statuses = [
  "confirmed",
  "processing",
  "packed",
  "shipped",
  "delivered",
  "cancelled"
];

const objectId = z.string().regex(/^[a-fA-F0-9]{24}$/);

const positiveInteger = max =>
  z.string()
    .regex(/^[1-9]\d*$/)
    .transform(Number)
    .pipe(z.number().int().min(1).max(max));

const listSchema = z.object({
  page: positiveInteger(1000).default(1),
  limit: positiveInteger(100).default(20),
  search: z.string().trim().max(100).optional(),
  status: z.enum(statuses).optional(),
  customerType: z.enum(["guest", "registered"]).optional()
}).strict();

const trackingUrl = z.string().trim().max(500)
  .refine(value => {
    try {
      const url = new URL(value);
      return url.protocol === "https:" &&
        !url.username &&
        !url.password &&
        Boolean(url.hostname);
    } catch {
      return false;
    }
  }, "Tracking URL must use HTTPS");

const shipmentSchema = z.object({
  courier: z.string().trim().min(2).max(100),
  awbNumber: z.string().trim().min(2).max(100)
    .regex(/^[a-zA-Z0-9_-]+$/),
  trackingUrl: trackingUrl.optional()
}).strict();

const transitionSchema = z.object({
  status: z.enum([
    "processing",
    "packed",
    "shipped",
    "delivered"
  ]),
  version: z.number().int().nonnegative()
    .max(Number.MAX_SAFE_INTEGER),
  note: z.string().trim().max(500).optional(),
  shipment: shipmentSchema.optional()
}).strict().superRefine((value, ctx) => {
  if (value.status === "shipped" && !value.shipment) {
    ctx.addIssue({
      code: "custom",
      path: ["shipment"],
      message: "Shipment details required"
    });
  }

  if (value.status !== "shipped" && value.shipment) {
    ctx.addIssue({
      code: "custom",
      path: ["shipment"],
      message: "Unexpected shipment details"
    });
  }
});

module.exports = {
  statuses,
  objectId,
  listSchema,
  shipmentSchema,
  transitionSchema
};
