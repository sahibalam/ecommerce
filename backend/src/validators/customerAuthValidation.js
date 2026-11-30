const { z } = require("zod");

const registrationSchema = z.object({
  firstName: z.string().trim().min(1).max(80),

  lastName: z.string().trim().max(80).default(""),

  username: z.string().trim().toLowerCase()
    .regex(/^[a-z0-9._-]{3,50}$/),

  email: z.string().trim().toLowerCase()
    .max(254).email(),

  phoneNumber: z.string().trim()
    .regex(/^(?:|\+[1-9]\d{7,14})$/)
    .default(""),

  password: z.string().min(12)
    .refine(value =>
      Buffer.byteLength(value, "utf8") <= 72
    ),

  crmConsent: z.boolean().default(false),

  marketingConsent: z.boolean().default(false),

  confirmPassword: z.string().max(72)

}).strict().refine(
  input => input.password === input.confirmPassword,
  {
    path: ["confirmPassword"],
    message: "Passwords do not match"
  }
);

module.exports = { registrationSchema };
