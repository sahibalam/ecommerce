const { z } = require("zod");

const objectId = z.string()
  .regex(/^[a-fA-F0-9]{24}$/);

const positiveInteger = max =>
  z.string()
    .regex(/^[1-9]\d*$/)
    .transform(Number)
    .pipe(z.number().int().min(1).max(max));

const listSchema = z.object({
  page: positiveInteger(1000).default(1),
  limit: positiveInteger(50).default(10)
}).strict();

module.exports = {
  objectId,
  listSchema
};
