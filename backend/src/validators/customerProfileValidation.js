const { z } = require("zod");

const customerProfileSchema = z.object({
  firstName: z.string().trim().min(1).max(80),

  lastName: z.string().trim().max(80),

  phoneNumber: z.string().trim()
    .regex(/^(?:|\+[1-9]\d{7,14})$/)

}).strict();

module.exports = {
  customerProfileSchema
};
