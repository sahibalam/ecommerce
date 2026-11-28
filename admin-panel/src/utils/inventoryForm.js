import { MAX_STOCK } from "./variantForm.js";

export const ADJUSTMENT_TYPES = Object.freeze([
  { value: "restock", label: "Restock" },
  { value: "adjustment", label: "Stock correction" },
  { value: "damage", label: "Damaged stock" },
  { value: "expiry", label: "Expired stock" },
  { value: "return", label: "Returned stock" }
]);

export function createInventoryForm(variantId = null) {
  return {
    variantId,
    type: "restock",
    quantity: "",
    reason: "",
    operationId: globalThis.crypto.randomUUID()
  };
}

export function buildAdjustmentPayload(form) {
  if (!ADJUSTMENT_TYPES.some(
    item => item.value === form.type
  )) {
    throw new Error("Select a valid adjustment type.");
  }

  const input = String(form.quantity ?? "").trim();

  if (!/^-?\d+$/.test(input)) {
    throw new Error("Quantity must be a whole number.");
  }

  const quantity = Number(input);

  if (
    !Number.isSafeInteger(quantity) ||
    quantity === 0 ||
    Math.abs(quantity) > MAX_STOCK
  ) {
    throw new Error("Invalid adjustment quantity.");
  }

  if (
    ["damage", "expiry"].includes(form.type) &&
    quantity >= 0
  ) {
    throw new Error(
      "Damaged or expired stock requires a negative quantity."
    );
  }

  if (
    ["restock", "return"].includes(form.type) &&
    quantity <= 0
  ) {
    throw new Error("Enter a positive quantity.");
  }

  const reason = String(form.reason ?? "").trim();

  if (reason.length < 3 || reason.length > 500) {
    throw new Error(
      "Enter an adjustment reason of 3 to 500 characters."
    );
  }

  const variantId = form.variantId || null;

  if (
    variantId !== null &&
    !/^[a-f0-9]{24}$/i.test(variantId)
  ) {
    throw new Error("Invalid variant selection.");
  }

  if (!/^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(
    form.operationId ?? ""
  )) {
    throw new Error("Invalid inventory operation ID.");
  }

  return {
    variantId,
    type: form.type,
    quantity,
    reason,
    operationId: form.operationId
  };
}

export function previewAdjustment(form, inventory) {
  const payload = buildAdjustmentPayload(form);

  const stock = inventory?.stockQuantity;
  const reserved = inventory?.reservedQuantity;

  if (
    !Number.isSafeInteger(stock) ||
    !Number.isSafeInteger(reserved) ||
    stock < 0 ||
    reserved < 0 ||
    reserved > stock ||
    stock > MAX_STOCK
  ) {
    throw new Error("Invalid inventory. Reload first.");
  }

  const nextStock = stock + payload.quantity;

  if (
    nextStock < reserved ||
    nextStock > MAX_STOCK
  ) {
    throw new Error(
      "Adjustment would exceed stock limits or affect reserved units."
    );
  }

  return {
    stockBefore: stock,
    stockAfter: nextStock,
    reservedQuantity: reserved,
    availableBefore: stock - reserved,
    availableAfter: nextStock - reserved
  };
}

export function getInventoryError(error) {
  const code = error?.response?.data?.code;

  const messages = {
    PRODUCT_UPDATE_CONFLICT:
      "Product changed. Reload before continuing.",

    SKU_ALREADY_EXISTS:
      "This SKU is already in use.",

    INVENTORY_OPERATION_CONFLICT:
      "This adjustment ID has already been used.",

    VARIANT_REQUIRED:
      "Select a product variant.",

    INVENTORY_TRACKING_DISABLED:
      "Inventory tracking is disabled.",

    PRODUCT_ARCHIVED:
      "Archived inventory cannot be adjusted.",

    VARIANT_DELETE_NOT_ALLOWED:
      "This variant has stock or inventory history."
  };

  if (Object.hasOwn(messages, code)) {
    return messages[code];
  }

  if (!error?.response) {
    return "Unable to complete the request. Reload and verify the current state.";
  }

  return "The request could not be completed. Review the details and try again.";
}
