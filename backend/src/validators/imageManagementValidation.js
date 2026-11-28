const { z } = require("zod");

const {
  objectId,
  parse
} = require("./productImageValidation");

const updateImage = z.object({
  altText: z.string()
    .trim()
    .max(200)
    .optional(),

  isPrimary: z.literal(true)
    .optional()
}).strict().refine(
  input => Object.keys(input).length > 0,
  "At least one image field is required"
);

const reorderImages = z.object({
  imageIds: z.array(objectId)
    .min(1)
    .max(10)
    .refine(
      ids => new Set(ids).size === ids.length,
      "Duplicate image IDs are not allowed"
    )
}).strict();

const emptyBody = z.object({}).strict();

module.exports = {
  objectId,
  parse,
  updateImage,
  reorderImages,
  emptyBody
};
