"use strict";

const { z } = require("zod");

const {
  isValidApiKey
} = require("../services/botclapCredentialService");

const apiKeySchema = z.string().refine(
  isValidApiKey,
  "Invalid BotClap API key"
);

const revisionSchema = z.number()
  .int()
  .nonnegative()
  .max(Number.MAX_SAFE_INTEGER - 1);

const updateIntegrationSchema = z.object({
  revision: revisionSchema,

  enabled: z.boolean(),

  storefrontChatEnabled: z.boolean(),

  customerSyncEnabled: z.boolean().optional(),

  apiKey: apiKeySchema.optional(),

  removeCredential: z.boolean().optional()
}).strict().superRefine((data, ctx) => {
  if (
    data.customerSyncEnabled === true &&
    (
      !data.enabled ||
      data.removeCredential ||
      data.apiKey
    )
  ) {
    ctx.addIssue({
      code: "custom",
      path: ["customerSyncEnabled"],
      message:
        "Enable and verify integration before enabling customer sync"
    });
  }

  if (data.apiKey && data.removeCredential) {
    ctx.addIssue({
      code: "custom",
      path: ["apiKey"],
      message: "Cannot replace and remove credential together"
    });
  }

  if (data.removeCredential && data.enabled) {
    ctx.addIssue({
      code: "custom",
      path: ["enabled"],
      message: "Disable integration before removing credential"
    });
  }
});

const testConnectionSchema = z.object({
  apiKey: apiKeySchema.optional()
}).strict();

module.exports = {
  updateIntegrationSchema,
  testConnectionSchema
};
