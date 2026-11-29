import {
  validateAddress
} from "./customerAddressValidation.js";

export function validateCheckoutContact(email) {
  const value = String(email ?? "")
    .trim()
    .toLowerCase();

  if (
    value.length > 254 ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)
  ) {
    throw new Error("Enter a valid email address.");
  }

  return value;
}

export function validateCheckoutDetails(email, address) {
  return {
    email: validateCheckoutContact(email),
    address: validateAddress(address)
  };
}

export function checkoutCartFingerprint(cart) {
  return JSON.stringify({
    revision: cart.revision ?? null,
    subtotal: cart.subtotal,
    currency: cart.currency,
    items: cart.items.map(item => ({
      productId: item.productId,
      variantId: item.variantId || null,
      quantity: item.quantity,
      unitPrice: item.unitPrice,
      available: item.available
    })).sort((a, b) =>
      `${a.productId}:${a.variantId}`.localeCompare(
        `${b.productId}:${b.variantId}`
      )
    )
  });
}
