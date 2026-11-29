import {
  cartItems,
  readGuestCart,
  saveGuestCart
} from "./cart";

export const PENDING_MERGE_KEY =
  "beauty-commerce:pending-cart-merge:v1";

export function prepareGuestMerge(
  storage,
  customerId,
  createId = () => crypto.randomUUID()
) {
  const raw = storage.getItem(PENDING_MERGE_KEY);

  if (raw) {
    const pending = JSON.parse(raw);

    if (pending.customerId !== customerId) {
      throw new Error(
        "A previous account has an unfinished cart merge. Sign in to that account to recover it."
      );
    }

    if (
      typeof pending.mergeId !== "string" ||
      !cartItems(pending.items).length
    ) {
      throw new Error("Invalid pending cart merge.");
    }

    return pending;
  }

  const items = readGuestCart(storage);

  if (!items.length) return null;

  const pending = {
    customerId,
    mergeId: createId(),
    items
  };

  storage.setItem(
    PENDING_MERGE_KEY,
    JSON.stringify(pending)
  );

  return pending;
}

export function completeGuestMerge(storage, pending) {
  const raw = storage.getItem(PENDING_MERGE_KEY);

  if (!raw) return;

  const current = JSON.parse(raw);

  if (
    current.mergeId !== pending.mergeId ||
    current.customerId !== pending.customerId
  ) {
    throw new Error("Cart merge changed. Refresh.");
  }

  const guest = readGuestCart(storage);

  if (
    guest.length &&
    JSON.stringify(guest) !==
      JSON.stringify(cartItems(pending.items))
  ) {
    throw new Error(
      "Guest cart changed during merging. Review your cart before continuing."
    );
  }

  saveGuestCart(storage, []);
  storage.removeItem(PENDING_MERGE_KEY);
}

export function hasPendingGuestMerge(storage) {
  return Boolean(storage.getItem(PENDING_MERGE_KEY));
}
