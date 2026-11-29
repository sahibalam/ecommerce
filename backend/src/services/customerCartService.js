const Cart = require("../models/CustomerCart");
const CatalogError = require("../utils/catalogError");
const { quoteCart } = require("./cartPricingService");

function normalizeItems(items) {
  return items.map(item => ({
    productId: String(item.productId),
    variantId: item.variantId
      ? String(item.variantId)
      : null,
    quantity: item.quantity
  }));
}

async function getOrCreate(customerId) {
  try {
    return await Cart.findOneAndUpdate(
      { customerId },
      {
        $setOnInsert: {
          customerId,
          items: [],
          revision: 0
        }
      },
      {
        upsert: true,
        returnDocument: "after",
        runValidators: true
      }
    ).lean();
  } catch (error) {
    if (error.code !== 11000) throw error;

    const existing = await Cart.findOne({
      customerId
    }).lean();

    if (!existing) throw error;
    return existing;
  }
}

async function present(cart) {
  return {
    revision: cart.revision,
    ...await quoteCart(normalizeItems(cart.items))
  };
}

async function getCart(customerId) {
  return present(await getOrCreate(customerId));
}

async function updateCart(customerId, input) {
  await getOrCreate(customerId);

  const cart = await Cart.findOneAndUpdate(
    {
      customerId,
      revision: input.revision
    },
    {
      $set: { items: input.items },
      $inc: { revision: 1 }
    },
    {
      returnDocument: "after",
      runValidators: true
    }
  ).lean();

  if (!cart) {
    throw new CatalogError(
      409,
      "CART_VERSION_CONFLICT",
      "Cart changed. Refresh and try again."
    );
  }

  return present(cart);
}


const { createHash } = require("node:crypto");

const MAX_MERGE_RECEIPTS = 1000;

function mergeItems(saved, guest) {
  const result = normalizeItems(saved);

  for (const item of normalizeItems(guest)) {
    const existing = result.find(entry =>
      entry.productId === item.productId &&
      entry.variantId === item.variantId
    );

    if (existing) {
      existing.quantity = Math.min(
        10,
        existing.quantity + item.quantity
      );
    } else {
      if (result.length >= 50) {
        throw new CatalogError(
          409,
          "CART_LIMIT_REACHED",
          "Remove items before merging your cart."
        );
      }

      result.push(item);
    }
  }

  return result;
}

function fingerprintItems(items) {
  const normalized = normalizeItems(items).sort((a, b) =>
    (a.productId + ":" + (a.variantId || ""))
      .localeCompare(b.productId + ":" + (b.variantId || ""))
  );

  return createHash("sha256")
    .update(JSON.stringify(normalized))
    .digest("hex");
}

async function mergeGuestCart(customerId, input) {
  if (String(customerId) !== input.customerId) {
    throw new CatalogError(
      403,
      "CART_OWNER_MISMATCH",
      "Cart session changed. Sign in again."
    );
  }

  const fingerprint = fingerprintItems(input.items);

  await getOrCreate(customerId);

  for (let attempt = 0; attempt < 8; attempt++) {
    const current = await Cart.findOne({
      customerId
    }).select("+mergeReceipts").lean();

    if (!current) {
      throw new CatalogError(
        503,
        "CART_UNAVAILABLE",
        "Cart temporarily unavailable."
      );
    }

    const receipts = current.mergeReceipts || [];

    const previous = receipts.find(
      receipt => receipt.mergeId === input.mergeId
    );

    if (previous) {
      if (previous.fingerprint !== fingerprint) {
        throw new CatalogError(
          409,
          "CART_MERGE_ID_CONFLICT",
          "Merge identifier already used."
        );
      }

      return present(current);
    }

    if (receipts.length >= MAX_MERGE_RECEIPTS) {
      throw new CatalogError(
        409,
        "CART_MERGE_LIMIT",
        "Automatic cart merge limit reached."
      );
    }

    const items = mergeItems(current.items, input.items);

    const updated = await Cart.findOneAndUpdate(
      {
        customerId,
        revision: current.revision,
        "mergeReceipts.mergeId": {
          $ne: input.mergeId
        }
      },
      {
        $set: { items },
        $push: {
          mergeReceipts: {
            mergeId: input.mergeId,
            fingerprint
          }
        },
        $inc: { revision: 1 }
      },
      {
        returnDocument: "after",
        runValidators: true
      }
    ).lean();

    if (updated) {
      return present(updated);
    }
  }

  throw new CatalogError(
    409,
    "CART_VERSION_CONFLICT",
    "Cart changed. Refresh and try again."
  );
}

module.exports = {
  mergeItems,
  fingerprintItems,
  mergeGuestCart,
  getCart,
  updateCart
};
