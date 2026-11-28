import { generateSlug } from "./catalogUtils.js";

import {
  rupeesToPaise,
  paiseToRupees,
  parseGstRate,
  calculatePricing
} from "./productPricing.js";

const OBJECT_ID = /^[a-f0-9]{24}$/i;
const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const SKU = /^[A-Z0-9][A-Z0-9._-]*$/;

const TEXT_LIMITS = Object.freeze({
  brandName: 150,
  shortDescription: 500,
  description: 20000,
  barcode: 80,
  netQuantity: 100,
  ingredients: 10000,
  howToUse: 5000,
  safetyInstructions: 5000,
  shelfLife: 100,
  countryOfOrigin: 100,
  manufacturer: 2000,
  seoTitle: 70,
  seoDescription: 160
});

const LIST_LIMITS = Object.freeze({
  skinTypes: [20, 80],
  hairTypes: [20, 80],
  benefits: [30, 500]
});

const BOOLEAN_FIELDS = [
  "trackInventory",
  "allowBackorders",
  "isFeatured",
  "isBestSeller",
  "isNewArrival"
];

function cleanText(value) {
  return String(value ?? "").trim();
}

function referenceId(value) {
  if (value && typeof value === "object") {
    return value._id ?? "";
  }

  return value ?? "";
}

function priceValue(value) {
  return value === null || value === undefined
    ? ""
    : paiseToRupees(value);
}

export function createProductForm(item = null) {
  const form = {
    name: item?.name ?? "",
    slug: item?.slug ?? "",
    customSlug: Boolean(item?.slug),

    categoryId: referenceId(item?.categoryId),

    collectionIds: Array.isArray(item?.collectionIds)
      ? item.collectionIds.map(referenceId)
      : [],

    mrp: priceValue(item?.mrp),
    sellingPrice: priceValue(item?.sellingPrice),
    costPrice: priceValue(item?.costPrice),

    gstRate: item?.gstRate == null
      ? ""
      : String(item.gstRate),

    sku: item?.sku ?? "",

    stockQuantity: String(item?.stockQuantity ?? 0),
    lowStockThreshold: String(item?.lowStockThreshold ?? 5),

    trackInventory: item?.trackInventory ?? true,
    allowBackorders: item?.allowBackorders ?? false,

    isFeatured: item?.isFeatured ?? false,
    isBestSeller: item?.isBestSeller ?? false,
    isNewArrival: item?.isNewArrival ?? false
  };

  for (const field of Object.keys(TEXT_LIMITS)) {
    form[field] = item?.[field] ?? "";
  }

  for (const field of Object.keys(LIST_LIMITS)) {
    form[field] = Array.isArray(item?.[field])
      ? [...item[field]]
      : [];
  }

  return form;
}

export function getProductSlug(form) {
  return form.customSlug
    ? cleanText(form.slug).toLowerCase()
    : generateSlug(cleanText(form.name));
}

function parseStock(value) {
  const input = cleanText(value);

  if (
    !/^\d+$/.test(input) ||
    Number(input) > 100000000
  ) {
    throw new Error(
      "Enter a whole number from 0 to 100000000."
    );
  }

  return Number(input);
}

function normalizeList(values) {
  return values.map(cleanText);
}

export function validateProductForm(form) {
  const errors = {};

  const name = cleanText(form.name);

  if (name.length < 2 || name.length > 200) {
    errors.name = "Enter a product name of 2 to 200 characters.";
  }

  const slug = getProductSlug(form);

  if (
    slug.length < 2 ||
    slug.length > 220 ||
    !SLUG.test(slug)
  ) {
    errors.slug = "Enter a valid English URL slug.";
  }

  if (!OBJECT_ID.test(form.categoryId ?? "")) {
    errors.categoryId = "Select a product category.";
  }

  const collections = form.collectionIds;

  if (
    !Array.isArray(collections) ||
    collections.length > 50 ||
    collections.some(id =>
      typeof id !== "string" || !OBJECT_ID.test(id)
    ) ||
    new Set(
      collections.map(id => String(id).toLowerCase())
    ).size !== collections.length
  ) {
    errors.collectionIds =
      "Select up to 50 unique collections.";
  }

  const sku = cleanText(form.sku).toUpperCase();

  if (
    sku.length < 2 ||
    sku.length > 80 ||
    !SKU.test(sku)
  ) {
    errors.sku = "Enter a valid SKU of 2 to 80 characters.";
  }

  for (const field of ["mrp", "sellingPrice"]) {
    try {
      rupeesToPaise(form[field]);
    } catch (error) {
      errors[field] = error.message;
    }
  }

  if (!errors.mrp && !errors.sellingPrice) {
    if (
      rupeesToPaise(form.sellingPrice) >
      rupeesToPaise(form.mrp)
    ) {
      errors.sellingPrice =
        "Selling price cannot exceed MRP.";
    }
  }

  if (cleanText(form.costPrice) !== "") {
    try {
      rupeesToPaise(form.costPrice);
    } catch (error) {
      errors.costPrice = error.message;
    }
  }

  try {
    parseGstRate(form.gstRate);
  } catch (error) {
    errors.gstRate = error.message;
  }

  for (const field of [
    "stockQuantity",
    "lowStockThreshold"
  ]) {
    try {
      parseStock(form[field]);
    } catch (error) {
      errors[field] = error.message;
    }
  }

  for (const field of BOOLEAN_FIELDS) {
    if (typeof form[field] !== "boolean") {
      errors[field] = "Invalid selection.";
    }
  }

  if (!form.trackInventory && form.allowBackorders) {
    errors.allowBackorders =
      "Enable inventory tracking before allowing backorders.";
  }

  for (const [field, max] of Object.entries(TEXT_LIMITS)) {
    if (cleanText(form[field]).length > max) {
      errors[field] = `Maximum ${max} characters allowed.`;
    }
  }

  for (const [field, limits] of Object.entries(LIST_LIMITS)) {
    const [maxItems, maxLength] = limits;
    const values = form[field];

    if (
      !Array.isArray(values) ||
      values.length > maxItems ||
      values.some(value =>
        typeof value !== "string" ||
        !value.trim() ||
        value.trim().length > maxLength
      ) ||
      new Set(
        values.map(value => cleanText(value).toLowerCase())
      ).size !== values.length
    ) {
      errors[field] =
        `Enter up to ${maxItems} unique values of ${maxLength} characters each.`;
    }
  }

  return errors;
}

export function buildProductPayload(form) {
  const errors = validateProductForm(form);

  if (Object.keys(errors).length) {
    const error = new Error("Invalid product form.");

    error.fields = errors;

    throw error;
  }

  const pricing = calculatePricing(form);

  const payload = {
    name: cleanText(form.name),
    slug: getProductSlug(form),

    categoryId: form.categoryId.toLowerCase(),

    collectionIds: form.collectionIds.map(
      id => id.toLowerCase()
    ),

    mrp: pricing.mrp,
    sellingPrice: pricing.sellingPrice,

    costPrice: cleanText(form.costPrice) === ""
      ? null
      : rupeesToPaise(form.costPrice),

    gstRate: pricing.gstRate,
    currency: "INR",

    sku: cleanText(form.sku).toUpperCase(),

    stockQuantity: parseStock(form.stockQuantity),
    lowStockThreshold: parseStock(form.lowStockThreshold)
  };

  for (const field of BOOLEAN_FIELDS) {
    payload[field] = form[field];
  }

  for (const field of Object.keys(TEXT_LIMITS)) {
    payload[field] = cleanText(form[field]);
  }

  for (const field of Object.keys(LIST_LIMITS)) {
    payload[field] = normalizeList(form[field]);
  }

  return payload;
}

export function validateProductPublishing(
  form,
  {
    images = [],
    category = null,
    parentCategory = null
  } = {}
) {
  const errors = validateProductForm(form);

  if (!cleanText(form.description)) {
    errors.description =
      "Product description is required for publishing.";
  }

  if (!cleanText(form.netQuantity)) {
    errors.netQuantity =
      "Net quantity is required for publishing.";
  }

  if (!errors.sellingPrice &&
      rupeesToPaise(form.sellingPrice) === 0) {
    errors.sellingPrice =
      "Selling price must be greater than zero.";
  }

  if (!errors.gstRate &&
      parseGstRate(form.gstRate) === null) {
    errors.gstRate =
      "Configure the applicable GST rate.";
  }

  if (
    !Array.isArray(images) ||
    images.length < 1 ||
    images.length > 10
  ) {
    errors.images =
      "Add between 1 and 10 verified product images.";
  } else if (
    images.filter(image => image?.isPrimary === true)
      .length !== 1
  ) {
    errors.images = "Select exactly one primary image.";
  }

  if (
    !category ||
    String(referenceId(category)).toLowerCase() !==
      String(form.categoryId).toLowerCase() ||
    category.isActive !== true
  ) {
    errors.categoryId =
      "Select an active product category.";
  } else if (
    category.parentId &&
    (
      !parentCategory ||
      String(referenceId(parentCategory)).toLowerCase() !==
        String(referenceId(category.parentId)).toLowerCase() ||
      parentCategory.isActive !== true
    )
  ) {
    errors.categoryId =
      "The parent category must also be active.";
  }

  return errors;
}
