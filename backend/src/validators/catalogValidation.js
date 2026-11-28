const { z } = require("zod");

const CatalogError = require("../utils/catalogError");

const objectId = z.string()
  .regex(/^[a-fA-F0-9]{24}$/)
  .transform(value => value.toLowerCase());

const slug = z.string()
  .trim()
  .toLowerCase()
  .min(2)
  .max(120)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);

const commonFields = {
  name: z.string().trim().min(2).max(100),

  slug: slug.optional(),

  description: z.string().trim().max(2000).optional(),

  isActive: z.boolean().optional(),

  displayOrder: z.number()
    .int()
    .min(0)
    .max(100000)
    .optional(),

  seoTitle: z.string().trim().max(70).optional(),

  seoDescription: z.string().trim().max(160).optional()
};

const categoryCreate = z.object({
  ...commonFields,
  parentId: objectId.nullable().optional()
}).strict();

const collectionCreate = z.object({
  ...commonFields,
  isFeatured: z.boolean().optional()
}).strict();

const categoryUpdate = categoryCreate
  .partial()
  .refine(value => Object.keys(value).length > 0);

const collectionUpdate = collectionCreate
  .partial()
  .refine(value => Object.keys(value).length > 0);

function integerQuery(min, max, defaultValue) {
  return z.string()
    .regex(/^[0-9]+$/)
    .transform(Number)
    .pipe(z.number().int().min(min).max(max))
    .optional()
    .transform(value => value ?? defaultValue);
}

const commonQuery = {
  page: integerQuery(1, 10000, 1),

  limit: integerQuery(1, 100, 20),

  search: z.string().trim().max(100).optional(),

  status: z.enum([
    "all",
    "active",
    "inactive"
  ]).optional().default("all"),

  sortBy: z.enum([
    "createdAt",
    "updatedAt",
    "name",
    "displayOrder"
  ]).optional().default("createdAt"),

  sortOrder: z.enum([
    "asc",
    "desc"
  ]).optional().default("desc")
};

const categoryQuery = z.object({
  ...commonQuery,
  parentId: z.union([
    z.literal("root"),
    objectId
  ]).optional()
}).strict();

const collectionQuery = z.object({
  ...commonQuery,
  featured: z.enum(["true", "false"]).optional()
}).strict();

function parse(schema, input) {
  const result = schema.safeParse(input);

  if (!result.success) {
    const fields = result.error.issues
      .map(issue => issue.path.join(".") || "request")
      .filter((value, index, array) =>
        array.indexOf(value) === index
      );

    throw new CatalogError(
      400,
      "INVALID_CATALOG_INPUT",
      "Invalid input: " + fields.join(", ")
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

  if (!slug.safeParse(value).success) {
    throw new CatalogError(
      400,
      "INVALID_GENERATED_SLUG",
      "Please provide a valid English URL slug"
    );
  }

  return value;
}

module.exports = {
  objectId,
  categoryCreate,
  categoryUpdate,
  categoryQuery,
  collectionCreate,
  collectionUpdate,
  collectionQuery,
  generateSlug,
  parse
};
