const { z } = require("zod");

const MAX_CART_ITEMS = 50;
const MAX_ITEM_QUANTITY = 10;

const objectId = z.string()
  .regex(/^[a-fA-F0-9]{24}$/)
  .transform(value => value.toLowerCase());

const cartItem = z.object({
  productId: objectId,
  variantId: objectId.nullable().default(null),
  quantity: z.number().int().min(1).max(MAX_ITEM_QUANTITY)
}).strict();

function itemKey(item) {
  return item.productId + ":" + (item.variantId || "");
}

const cartItems = z.array(cartItem)
  .max(MAX_CART_ITEMS)
  .refine(items =>
    new Set(items.map(itemKey)).size === items.length,
    "Duplicate cart items"
  );

const cartInput = z.object({
  items: cartItems
}).strict();

const updateInput = z.object({
  items: cartItems,
  revision: z.number().int().nonnegative()
}).strict();

const mergeInput = z.object({
  mergeId: z.string().uuid(),
  customerId: objectId,
  items: cartItems.refine(items => items.length > 0)
}).strict();

module.exports = {
  mergeInput,
  MAX_CART_ITEMS,
  MAX_ITEM_QUANTITY,
  cartItem,
  cartInput,
  updateInput,
  itemKey
};
