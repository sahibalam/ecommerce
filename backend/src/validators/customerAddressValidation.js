const { z } = require("zod");
const states = require("../constants/indianStates");

const requiredText = max =>
  z.string().trim().min(1).max(max);

const optionalText = max =>
  z.string().trim().max(max).default("");

const mobile = z.string().trim()
  .regex(/^\+91[6-9]\d{9}$/);

const customerAddressSchema = z.object({
  label: z.enum(["Home", "Office", "Other"]),

  recipientName: requiredText(100),

  phoneNumber: mobile,

  alternatePhoneNumber: z.string().trim()
    .regex(/^(?:|\+91[6-9]\d{9})$/)
    .default(""),

  addressLine1: requiredText(200),

  addressLine2: requiredText(200),

  landmark: optionalText(150),

  city: requiredText(100),

  state: z.enum(states),

  pincode: z.string().trim()
    .regex(/^[1-9]\d{5}$/),

  country: z.literal("India").default("India"),

  isDefault: z.boolean().default(false)

}).strict();

module.exports = {
  customerAddressSchema
};
