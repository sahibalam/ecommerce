const { z } = require("zod");

const {
  objectId
} = require("./variantValidation");

function positiveInteger(max, defaultValue) {
  return z.string()
    .regex(/^[1-9][0-9]*$/)
    .transform(Number)
    .pipe(z.number().int().min(1).max(max))
    .optional()
    .transform(value => value ?? defaultValue);
}

const movementQuery = z.object({
  page: positiveInteger(10000, 1),
  limit: positiveInteger(100, 20),
  variantId: objectId.optional()
}).strict();

module.exports = {
  movementQuery
};
