const { z } = require("zod");

const objectId = z.string()
  .regex(/^[a-fA-F0-9]{24}$/)
  .transform(value => value.toLowerCase());

const money = z.number()
  .int().min(0).max(1000000000);

const stock = z.number()
  .int().min(0).max(100000000);

const options = z.array(z.object({
  name: z.string().trim().min(1).max(50),
  value: z.string().trim().min(1).max(100)
}).strict())
  .min(1)
  .max(3)
  .refine(values =>
    new Set(values.map(item =>
      item.name.normalize("NFKC").toLowerCase()
    )).size === values.length
  );

const variantFields = z.object({
  options,

  sku: z.string()
    .trim()
    .toUpperCase()
    .min(2)
    .max(80)
    .regex(/^[A-Z0-9][A-Z0-9._-]*$/),

  barcode: z.string().trim().max(80).optional(),

  mrp: money,
  sellingPrice: money,

  costPrice: money.nullable().optional(),

  lowStockThreshold: stock.optional(),

  netQuantity: z.string().trim().max(100).optional(),

  imageId: objectId.nullable().optional(),

  isActive: z.boolean().optional(),

  displayOrder: z.number()
    .int().min(0).max(100000).optional()
}).strict();

function validPrices(value) {
  return value.mrp === undefined ||
    value.sellingPrice === undefined ||
    value.sellingPrice <= value.mrp;
}

const variantCreate = variantFields.extend({
  openingStock: stock.optional()
}).refine(validPrices);

const variantUpdate = variantFields
  .partial()
  .refine(value => Object.keys(value).length > 0)
  .refine(validPrices);

const stockAdjustment = z.object({
  variantId: objectId.nullable().optional(),

  type: z.enum([
    "restock",
    "adjustment",
    "damage",
    "expiry",
    "return"
  ]),

  quantity: z.number()
    .int()
    .min(-100000000)
    .max(100000000)
    .refine(value => value !== 0),

  reason: z.string().trim().min(3).max(500),

  operationId: z.string()
    .uuid()
}).strict().refine(value => {
  if (value.type === "adjustment") return true;

  if (["damage", "expiry"].includes(value.type)) {
    return value.quantity < 0;
  }

  return value.quantity > 0;
});

module.exports = {
  objectId,
  variantCreate,
  variantUpdate,
  stockAdjustment
};
