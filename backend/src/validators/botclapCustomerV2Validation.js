"use strict";

const { z } = require("zod");

const pastDate = z.iso.datetime().refine(
  value => Date.parse(value) <= Date.now(),
  "Future timestamps are not permitted"
);

const purchaseSchema = z.object({
  totalOrders: z.number().int().nonnegative()
    .max(Number.MAX_SAFE_INTEGER),

  totalPurchaseAmountPaise: z.number().int().nonnegative()
    .max(Number.MAX_SAFE_INTEGER),

  currency: z.literal("INR"),

  lastPurchaseAt: pastDate.nullable(),

  snapshotAt: pastDate
}).strict().superRefine((data, ctx) => {
  if (
    data.totalOrders === 0 &&
    (
      data.totalPurchaseAmountPaise !== 0 ||
      data.lastPurchaseAt !== null
    )
  ) {
    ctx.addIssue({
      code: "custom",
      message: "Invalid empty purchase history"
    });
  }

  if (
    data.totalOrders > 0 &&
    !data.lastPurchaseAt
  ) {
    ctx.addIssue({
      code: "custom",
      message: "Last purchase date is required"
    });
  }

  if (
    data.lastPurchaseAt &&
    Date.parse(data.lastPurchaseAt) >
      Date.parse(data.snapshotAt)
  ) {
    ctx.addIssue({
      code: "custom",
      message: "Invalid purchase snapshot"
    });
  }
});

const customerSyncV2Schema = z.object({
  version: z.literal(2),

  source: z.literal("ecommerce"),

  customerType: z.literal("registered"),

  referenceId: z.string().regex(/^[a-f0-9]{24}$/),

  name: z.string().trim().min(1).max(161),

  phoneNumber: z.string()
    .regex(/^[1-9][0-9]{7,14}$/)
    .refine(value => value !== "16505550101"),

  email: z.string().email().max(254),

  phoneVerifiedAt: pastDate,

  processingAuthorization: z.object({
    type: z.literal("service_provider_processing"),
    policyVersion: z.string().trim().min(1).max(100),
    approvalReference: z.string().trim().min(1).max(200),
    approvedAt: pastDate,
    purchaseHistoryAuthorized: z.boolean()
  }).strict(),

  marketingConsent: z.literal(false),

  purchaseAttributes: purchaseSchema.optional()

}).strict().superRefine((data, ctx) => {
  if (
    data.purchaseAttributes &&
    !data.processingAuthorization.purchaseHistoryAuthorized
  ) {
    ctx.addIssue({
      code: "custom",
      message: "Purchase history is not authorized"
    });
  }
});

module.exports = {
  customerSyncV2Schema
};
