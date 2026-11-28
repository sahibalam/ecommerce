const { z } = require("zod");
const CatalogError = require("../utils/catalogError");

const slug = z.string()
  .trim()
  .toLowerCase()
  .min(2)
  .max(220)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);

function integer(min, max) {
  return z.string()
    .regex(/^\d{1,10}$/)
    .transform(Number)
    .pipe(z.number().int().min(min).max(max));
}

const boolean = z.enum(["true", "false"])
  .transform(value => value === "true");

const productQuery = z.object({
  search: z.string().trim().min(1).max(100).optional(),

  category: slug.optional(),
  collection: slug.optional(),

  featured: boolean.optional(),
  bestSeller: boolean.optional(),
  newArrival: boolean.optional(),
  inStock: boolean.optional(),

  minPrice: integer(0, 1000000000).optional(),
  maxPrice: integer(0, 1000000000).optional(),

  sort: z.enum([
    "newest",
    "price-asc",
    "price-desc",
    "name-asc",
    "name-desc"
  ]).default("newest"),

  page: integer(1, 1000).default(1),
  limit: integer(1, 50).default(20)

}).strict().refine(
  value =>
    value.minPrice === undefined ||
    value.maxPrice === undefined ||
    value.minPrice <= value.maxPrice,
  {
    message: "Minimum price cannot exceed maximum price"
  }
);

const catalogQuery = z.object({
  page: integer(1, 1000).default(1),
  limit: integer(1, 100).default(50)
}).strict();

const emptyQuery = z.object({}).strict();

function parse(schema, input) {
  const result = schema.safeParse(input);

  if (!result.success) {
    throw new CatalogError(
      400,
      "INVALID_STOREFRONT_INPUT",
      "Invalid storefront request"
    );
  }

  return result.data;
}

module.exports = {
  slug,
  productQuery,
  catalogQuery,
  emptyQuery,
  parse
};
