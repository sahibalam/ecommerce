"use strict";

const { z } = require("zod");

const customerConsentSchema = z.strictObject({
  crmConsent: z.boolean(),
  marketingConsent: z.boolean()
}).refine(
  value => !value.marketingConsent || value.crmConsent,
  {
    path: ["marketingConsent"],
    message: "CRM consent is required for marketing"
  }
);

module.exports = { customerConsentSchema };
