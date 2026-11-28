const { z } = require("zod");

const CatalogError = require("../utils/catalogError");

const objectId = z.string()
  .regex(/^[a-fA-F0-9]{24}$/)
  .transform(value => value.toLowerCase());

const uploadRequest = z.object({
  contentType: z.enum([
    "image/jpeg",
    "image/png",
    "image/webp"
  ]),

  size: z.number()
    .int()
    .min(1)
    .max(5242880)
}).strict();

const confirmRequest = z.object({
  uploadId: objectId,

  altText: z.string()
    .trim()
    .max(200)
    .default("")
}).strict();

function parse(schema, input) {
  const result = schema.safeParse(input);

  if (!result.success) {
    throw new CatalogError(
      400,
      "INVALID_IMAGE_REQUEST",
      "Invalid product image request"
    );
  }

  return result.data;
}

module.exports = {
  objectId,
  uploadRequest,
  confirmRequest,
  parse
};
