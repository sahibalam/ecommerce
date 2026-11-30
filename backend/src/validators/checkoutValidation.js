const { z } = require("zod");

const {
  cartInput
} = require("./cartValidation");

const {
  customerAddressSchema
} = require("./customerAddressValidation");

const email = z.string()
  .trim()
  .toLowerCase()
  .email()
  .max(254);

const objectId = z.string()
  .regex(/^[a-fA-F0-9]{24}$/)
  .transform(value => value.toLowerCase());

const guestCheckoutSchema = z.object({
  whatsappOrderUpdates: z.boolean().default(false),
  crmConsent: z.boolean().default(false),
  marketingConsent: z.boolean().default(false),

  email,
  address: customerAddressSchema,
  items: cartInput.shape.items.refine(
    items => items.length > 0
  )
}).strict();

const customerCheckoutSchema = z.object({
  whatsappOrderUpdates: z.boolean().default(false),
  crmConsent: z.boolean().default(false),
  marketingConsent: z.boolean().default(false),

  email,

  address: customerAddressSchema.optional(),

  savedAddressId: objectId.optional(),

  cartRevision: z.number()
    .int()
    .nonnegative()
}).strict().refine(
  value =>
    Boolean(value.address) !==
    Boolean(value.savedAddressId),
  "Provide exactly one delivery address"
);

const checkoutTokenSchema = z.object({
  token: z.string().regex(/^[a-f0-9]{64}$/)
}).strict();

module.exports = {
  guestCheckoutSchema,
  customerCheckoutSchema,
  checkoutTokenSchema
};
