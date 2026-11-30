"use strict";

const { z } = require("zod");

const customerConsentSchema = z.strictObject({
  crmConsent: z.boolean(),
  marketingConsent: z.boolean()
});

module.exports = { customerConsentSchema };
