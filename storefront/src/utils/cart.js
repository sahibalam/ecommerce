export const MAX_CART_ITEMS = 50;
export const MAX_ITEM_QUANTITY = 10;

export const GUEST_CART_KEY = "beauty-commerce:guest-cart:v1";

export function itemKey(item) {
  return item.productId + ":" + (item.variantId || "");
}

export function cartItems(items) {
  if (!Array.isArray(items) || items.length > MAX_CART_ITEMS) {
    throw new Error("Invalid cart items.");
  }

  const seen = new Set();

  return items.map(item => {
    const result = {
      productId: item.productId,
      variantId: item.variantId || null,
      quantity: item.quantity
    };

    if (
      !/^[a-f0-9]{24}$/.test(result.productId) ||
      (
        result.variantId !== null &&
        !/^[a-f0-9]{24}$/.test(result.variantId)
      ) ||
      !Number.isInteger(result.quantity) ||
      result.quantity < 1 ||
      result.quantity > MAX_ITEM_QUANTITY
    ) {
      throw new Error("Invalid cart item.");
    }

    const key = itemKey(result);

    if (seen.has(key)) {
      throw new Error("Duplicate cart item.");
    }

    seen.add(key);
    return result;
  });
}

export function addItem(items, item) {
  const next = cartItems(items);
  const incoming = cartItems([item])[0];

  const existing = next.find(
    entry => itemKey(entry) === itemKey(incoming)
  );

  if (existing) {
    if (existing.quantity + incoming.quantity > MAX_ITEM_QUANTITY) {
      throw new Error("Maximum 10 units per item.");
    }

    existing.quantity += incoming.quantity;
  } else {
    if (next.length >= MAX_CART_ITEMS) {
      throw new Error("Maximum 50 different cart items.");
    }

    next.push(incoming);
  }

  return next;
}

export function mergeCarts(saved, guest) {
  const result = cartItems(saved);

  for (const item of cartItems(guest)) {
    const existing = result.find(
      entry => itemKey(entry) === itemKey(item)
    );

    if (existing) {
      existing.quantity = Math.min(
        MAX_ITEM_QUANTITY,
        existing.quantity + item.quantity
      );
    } else {
      if (result.length >= MAX_CART_ITEMS) {
        throw new Error(
          "Cart limit reached. Remove items before merging."
        );
      }

      result.push(item);
    }
  }

  return result;
}

export function readGuestCart(storage) {
  const raw = storage.getItem(GUEST_CART_KEY);

  if (!raw) return [];

  return cartItems(JSON.parse(raw));
}

export function saveGuestCart(storage, items) {
  storage.setItem(
    GUEST_CART_KEY,
    JSON.stringify(cartItems(items))
  );
}

export function cartError(error) {
  if (error.response?.status === 409) {
    return "Your cart changed. Refresh the cart and try again.";
  }

  if (error.response?.status === 401) {
    return "Please sign in again.";
  }

  if (error.response?.status === 429) {
    return "Too many requests. Please try again shortly.";
  }

  if (error.response || error.request) {
    return "Unable to confirm cart changes. Refresh and try again.";
  }

  return error.message || "Unable to update shopping cart.";
}
