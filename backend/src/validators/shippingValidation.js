const { z } = require("zod");

const shippingSettingsSchema = z.object({
  enabled: z.boolean(),

  standardCharge: z.number()
    .int()
    .min(0)
    .max(10000000),

  freeShippingEnabled: z.boolean(),

  freeShippingThreshold: z.number()
    .int()
    .min(1)
    .max(1000000000),

  revision: z.number()
    .int()
    .nonnegative()
    .max(Number.MAX_SAFE_INTEGER - 1)
}).strict();

module.exports = {
  shippingSettingsSchema
};
