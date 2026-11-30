"use strict";

const { z } = require("zod");

const customerSyncSchema = z.strictObject({
  version: z.literal(1),

  customerType: z.enum(["registered", "guest"]),

  referenceId: z.string()
    .length(24)
    .regex(/^[a-f0-9]{24}$/),

  name: z.string().trim().min(1).max(161),

  phoneNumber: z.string()
    .min(8)
    .max(15)
    .regex(/^[1-9][0-9]+$/)
    .refine(value => !/\D/.test(value)),

  email: z.string().trim().max(254).email(),

  city: z.string().trim().max(100).default(""),

  state: z.string().trim().max(100).default(""),

  crmConsent: z.literal(true),

  marketingConsent: z.boolean().default(false),

  consentRecordedAt: z.iso.datetime()
    .refine(value => Date.parse(value) <= Date.now()),

  purchaseAttributes: z.strictObject({
    totalOrders: z.number()
      .int().min(0).max(Number.MAX_SAFE_INTEGER),

    totalPurchaseAmountPaise: z.number()
      .int().min(0).max(Number.MAX_SAFE_INTEGER),

    currency: z.literal("INR"),

    lastPurchaseAt: z.iso.datetime().nullable(),

    snapshotAt: z.iso.datetime()
  }).superRefine((value, ctx) => {
    const snapshot = Date.parse(value.snapshotAt);

    if (
      snapshot > Date.now() ||
      (value.totalOrders === 0 &&
        (value.totalPurchaseAmountPaise !== 0 ||
         value.lastPurchaseAt !== null)) ||
      (value.totalOrders > 0 &&
        (!value.lastPurchaseAt ||
         Date.parse(value.lastPurchaseAt) > snapshot))
    ) {
      ctx.addIssue({
        code: "custom",
        message: "Invalid purchase snapshot"
      });
    }
  }).optional(),

  source: z.literal("ecommerce")
});

module.exports = { customerSyncSchema };
