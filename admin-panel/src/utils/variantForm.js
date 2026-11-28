import {
  rupeesToPaise,
  paiseToRupees
} from "./productPricing.js";

export const MAX_VARIANTS = 100;
export const MAX_VARIANT_OPTIONS = 3;
export const MAX_STOCK = 100000000;

export function parseWholeNumber(
  value,
  label,
  max = MAX_STOCK
) {
  const text = String(value ?? "").trim();

  if (!/^\d+$/.test(text)) {
    throw new Error(`${label} must be a whole number.`);
  }

  const number = Number(text);

  if (
    !Number.isSafeInteger(number) ||
    number < 0 ||
    number > max
  ) {
    throw new Error(`${label} is outside the allowed range.`);
  }

  return number;
}

function text(value, label, max, required = false) {
  const result = String(value ?? "").trim();

  if (
    result.length > max ||
    (required && !result)
  ) {
    throw new Error(`Invalid ${label}.`);
  }

  return result;
}

export function createVariantForm(item = null) {
  return {
    options: item?.options?.length
      ? item.options.map(option => ({
          name: option.name,
          value: option.value
        }))
      : [{ name: "Size", value: "" }],

    sku: item?.sku ?? "",
    barcode: item?.barcode ?? "",

    mrp: item?.mrp == null
      ? ""
      : paiseToRupees(item.mrp),

    sellingPrice: item?.sellingPrice == null
      ? ""
      : paiseToRupees(item.sellingPrice),

    costPrice: item?.costPrice == null
      ? ""
      : paiseToRupees(item.costPrice),

    openingStock: "0",
    lowStockThreshold: String(
      item?.lowStockThreshold ?? 5
    ),

    netQuantity: item?.netQuantity ?? "",
    imageId: item?.imageId ?? "",
    isActive: item?.isActive ?? true,
    displayOrder: String(item?.displayOrder ?? 0)
  };
}

export function normalizeVariantOptions(options) {
  if (
    !Array.isArray(options) ||
    options.length < 1 ||
    options.length > MAX_VARIANT_OPTIONS
  ) {
    throw new Error("Add between one and three options.");
  }

  const result = options.map(option => ({
    name: text(option.name, "option name", 50, true),
    value: text(option.value, "option value", 100, true)
  }));

  const names = result.map(option =>
    option.name.normalize("NFKC").toLowerCase()
  );

  if (new Set(names).size !== names.length) {
    throw new Error("Option names must be unique.");
  }

  return result;
}

export function buildVariantPayload(
  form,
  { editing = false } = {}
) {
  const sku = text(form.sku, "SKU", 80, true)
    .toUpperCase();

  if (!/^[A-Z0-9][A-Z0-9._-]{1,79}$/.test(sku)) {
    throw new Error("Enter a valid variant SKU.");
  }

  const mrp = rupeesToPaise(form.mrp);
  const sellingPrice = rupeesToPaise(form.sellingPrice);

  if (sellingPrice > mrp) {
    throw new Error("Selling price cannot exceed MRP.");
  }

  const imageId = form.imageId || null;

  if (
    imageId !== null &&
    !/^[a-f0-9]{24}$/i.test(imageId)
  ) {
    throw new Error("Invalid variant image.");
  }

  if (typeof form.isActive !== "boolean") {
    throw new Error("Invalid variant status.");
  }

  const payload = {
    options: normalizeVariantOptions(form.options),
    sku,
    barcode: text(form.barcode, "barcode", 80),
    mrp,
    sellingPrice,

    costPrice: String(form.costPrice ?? "").trim()
      ? rupeesToPaise(form.costPrice)
      : null,

    lowStockThreshold: parseWholeNumber(
      form.lowStockThreshold,
      "Low stock threshold"
    ),

    netQuantity: text(
      form.netQuantity,
      "net quantity",
      100
    ),

    imageId,
    isActive: form.isActive,

    displayOrder: parseWholeNumber(
      form.displayOrder,
      "Display order",
      100000
    )
  };

  if (!editing) {
    payload.openingStock = parseWholeNumber(
      form.openingStock,
      "Opening stock"
    );
  }

  return payload;
}

export function validateVariantForm(form, options) {
  try {
    buildVariantPayload(form, options);
    return "";
  } catch (error) {
    return error.message;
  }
}
