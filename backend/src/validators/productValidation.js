const { z } = require("zod");
const CatalogError = require("../utils/catalogError");

const objectId = z.string()
  .regex(/^[a-fA-F0-9]{24}$/)
  .transform(value => value.toLowerCase());

const slug = z.string()
  .trim()
  .toLowerCase()
  .min(2)
  .max(220)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);

const money = z.number()
  .int()
  .min(0)
  .max(1000000000);

const stock = z.number()
  .int()
  .min(0)
  .max(100000000);

const gstRate = z.number()
  .min(0)
  .max(100)
  .refine(value =>
    Math.abs(value * 100 - Math.round(value * 100)) < 0.000001
  )
  .nullable();

function text(max) {
  return z.string().trim().max(max).optional();
}

function uniqueArray(schema, max, normalize = value => value) {
  return z.array(schema)
    .max(max)
    .refine(values =>
      new Set(values.map(normalize)).size === values.length
    );
}

function stringList(maxItems, maxLength) {
  return uniqueArray(
    z.string().trim().min(1).max(maxLength),
    maxItems,
    value => value.toLowerCase()
  ).optional();
}

const fields = {
  name: z.string().trim().min(2).max(200),
  slug: slug.optional(),
  brandName: text(150),
  shortDescription: text(500),
  description: text(20000),

  categoryId: objectId,
  collectionIds: uniqueArray(objectId, 50).optional(),

  mrp: money,
  sellingPrice: money,
  costPrice: money.nullable().optional(),
  gstRate: gstRate.optional(),
  currency: z.literal("INR").optional(),

  sku: z.string()
    .trim()
    .toUpperCase()
    .min(2)
    .max(80)
    .regex(/^[A-Z0-9][A-Z0-9._-]*$/),

  barcode: text(80),
  stockQuantity: stock.optional(),
  lowStockThreshold: stock.optional(),
  trackInventory: z.boolean().optional(),
  allowBackorders: z.boolean().optional(),

  netQuantity: text(100),

  skinTypes: stringList(20, 80),
  hairTypes: stringList(20, 80),
  ingredients: text(10000),
  benefits: stringList(30, 500),
  howToUse: text(5000),
  safetyInstructions: text(5000),

  shelfLife: text(100),
  countryOfOrigin: text(100),
  manufacturer: text(2000),

  isFeatured: z.boolean().optional(),
  isBestSeller: z.boolean().optional(),
  isNewArrival: z.boolean().optional(),

  seoTitle: text(70),
  seoDescription: text(160)
};

const baseSchema = z.object(fields).strict();

function validPrices(value) {
  return value.mrp === undefined ||
    value.sellingPrice === undefined ||
    value.sellingPrice <= value.mrp;
}

const productCreate = baseSchema.refine(validPrices);

const productUpdate = baseSchema
  .partial()
  .refine(value => Object.keys(value).length > 0)
  .refine(validPrices);

function integerQuery(min, max, defaultValue) {
  return z.string()
    .regex(/^[0-9]+$/)
    .transform(Number)
    .pipe(z.number().int().min(min).max(max))
    .optional()
    .transform(value => value ?? defaultValue);
}

const productQuery = z.object({
  page: integerQuery(1, 10000, 1),
  limit: integerQuery(1, 100, 20),

  search: z.string().trim().max(100).optional(),

  status: z.enum([
    "all", "draft", "published", "archived"
  ]).default("all"),

  categoryId: objectId.optional(),
  collectionId: objectId.optional(),

  featured: z.enum(["true", "false"]).optional(),

  sortBy: z.enum([
    "createdAt",
    "updatedAt",
    "name",
    "sellingPrice",
    "stockQuantity",
    "sku"
  ]).default("createdAt"),

  sortOrder: z.enum(["asc", "desc"]).default("desc")
}).strict();

const emptyBody = z.object({}).strict();

function parse(schema, input) {
  const result = schema.safeParse(input);

  if (!result.success) {
    throw new CatalogError(
      400,
      "INVALID_PRODUCT_INPUT",
      "Invalid product data or request parameters"
    );
  }

  return result.data;
}

function generateSlug(name) {
  const value = name
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");

  const result = slug.safeParse(value);

  if (!result.success) {
    throw new CatalogError(
      400,
      "INVALID_PRODUCT_SLUG",
      "Provide a valid product URL slug"
    );
  }

  return result.data;
}

module.exports = {
  objectId,
  productCreate,
  productUpdate,
  productQuery,
  emptyBody,
  parse,
  generateSlug
};
