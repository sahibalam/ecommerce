const test = require("node:test");
const assert = require("node:assert/strict");
const mongoose = require("mongoose");

const Product = require("../../src/models/Product");

function fixture(overrides = {}) {
  return new Product({
    name: "Vitamin C Face Serum",
    slug: "vitamin-c-face-serum",
    categoryId: new mongoose.Types.ObjectId(),
    sku: "VCS-30ML",
    mrp: 69900,
    sellingPrice: 49900,
    ...overrides
  });
}

function image(overrides = {}) {
  return {
    key: "products/test/serum.webp",
    altText: "Product image",
    displayOrder: 0,
    isPrimary: true,
    ...overrides
  };
}

function published(overrides = {}) {
  return fixture({
    status: "published",
    description: "Vitamin C face serum",
    netQuantity: "30 ml",
    gstRate: 18,
    images: [image()],
    publishedAt: new Date(),
    ...overrides
  });
}

async function rejectsField(document, field) {
  await assert.rejects(
    document.validate(),
    error => Boolean(error.errors?.[field])
  );
}

test("Valid draft product and defaults", async () => {
  const product = fixture();

  await product.validate();

  assert.equal(product.status, "draft");
  assert.equal(product.currency, "INR");
  assert.equal(product.stockQuantity, 0);
  assert.equal(product.trackInventory, true);
  assert.equal(product.allowBackorders, false);
  assert.equal(product.costPrice, null);
  assert.equal(product.gstRate, null);
  assert.equal(product.images.length, 0);
  assert.equal(product.collectionIds.length, 0);
  assert.equal(product.publishedAt, null);
});

test("Product name is trimmed", async () => {
  const product = fixture({ name: "  Face Serum  " });
  await product.validate();
  assert.equal(product.name, "Face Serum");
});

test("SKU is normalized to uppercase", async () => {
  const product = fixture({ sku: "vcs-30ml" });
  await product.validate();
  assert.equal(product.sku, "VCS-30ML");
});

test("Slug is normalized to lowercase", async () => {
  const product = fixture({ slug: "FACE-SERUM" });
  await product.validate();
  assert.equal(product.slug, "face-serum");
});

const invalidCases = [
  ["Missing product name", { name: undefined }, "name"],
  ["Missing SKU", { sku: undefined }, "sku"],
  ["Invalid SKU", { sku: "bad sku!" }, "sku"],
  ["Missing slug", { slug: undefined }, "slug"],
  ["Invalid slug", { slug: "bad slug!" }, "slug"],
  ["Missing category", { categoryId: undefined }, "categoryId"],
  ["Invalid category ID", { categoryId: "invalid" }, "categoryId"],
  ["Missing MRP", { mrp: undefined }, "mrp"],
  ["Missing selling price", { sellingPrice: undefined }, "sellingPrice"],
  ["Negative MRP", { mrp: -100 }, "mrp"],
  ["Negative selling price", { sellingPrice: -100 }, "sellingPrice"],
  ["Fractional price", { sellingPrice: 49900.5 }, "sellingPrice"],
  ["Selling price above MRP", { sellingPrice: 70000 }, "sellingPrice"],
  ["Negative cost price", { costPrice: -100 }, "costPrice"],
  ["Fractional cost price", { costPrice: 100.5 }, "costPrice"],
  ["Negative stock", { stockQuantity: -1 }, "stockQuantity"],
  ["Fractional stock", { stockQuantity: 1.5 }, "stockQuantity"],
  ["Negative threshold", { lowStockThreshold: -1 }, "lowStockThreshold"],
  ["Invalid GST rate", { gstRate: 101 }, "gstRate"],
  ["Negative GST rate", { gstRate: -1 }, "gstRate"],
  ["Excess GST precision", { gstRate: 18.123 }, "gstRate"],
  ["Invalid currency", { currency: "USD" }, "currency"],
  ["Invalid status", { status: "unknown" }, "status"],
  ["SEO title too long", { seoTitle: "a".repeat(71) }, "seoTitle"],
  ["SEO description too long", { seoDescription: "a".repeat(161) }, "seoDescription"],
  ["Duplicate skin types", { skinTypes: ["Dry", "dry"] }, "skinTypes"],
  ["Duplicate benefits", { benefits: ["Hydration", "hydration"] }, "benefits"],
  ["Backorders without tracking", {
    trackInventory: false,
    allowBackorders: true
  }, "allowBackorders"]
];

for (const [name, overrides, field] of invalidCases) {
  test(name, async () => {
    await rejectsField(fixture(overrides), field);
  });
}

test("Multiple collection references accepted", async () => {
  const product = fixture({
    collectionIds: [
      new mongoose.Types.ObjectId(),
      new mongoose.Types.ObjectId()
    ]
  });

  await product.validate();
});

test("Duplicate collection references rejected", async () => {
  const id = new mongoose.Types.ObjectId();

  await rejectsField(
    fixture({ collectionIds: [id, id] }),
    "collectionIds"
  );
});

test("Excess collection references rejected", async () => {
  await rejectsField(
    fixture({
      collectionIds: Array.from(
        { length: 51 },
        () => new mongoose.Types.ObjectId()
      )
    }),
    "collectionIds"
  );
});

test("Optional cost price accepted", async () => {
  await fixture({ costPrice: 25000 }).validate();
});

test("Zero GST rate accepted", async () => {
  await fixture({ gstRate: 0 }).validate();
});

test("Valid image metadata accepted", async () => {
  await fixture({ images: [image()] }).validate();
});

test("Duplicate image keys rejected", async () => {
  await rejectsField(
    fixture({
      images: [
        image(),
        image({ isPrimary: false })
      ]
    }),
    "images"
  );
});

test("Multiple primary images rejected", async () => {
  await rejectsField(
    fixture({
      images: [
        image(),
        image({ key: "products/test/second.webp" })
      ]
    }),
    "images"
  );
});

test("More than ten images rejected", async () => {
  await rejectsField(
    fixture({
      images: Array.from({ length: 11 }, (_, index) =>
        image({
          key: `products/test/image-${index}.webp`,
          isPrimary: index === 0
        })
      )
    }),
    "images"
  );
});

test("External image URL rejected", async () => {
  await rejectsField(
    fixture({
      images: [image({ key: "https://example.com/image.webp" })]
    }),
    "images.0.key"
  );
});

test("Invalid image extension rejected", async () => {
  await rejectsField(
    fixture({
      images: [image({ key: "products/test/file.exe" })]
    }),
    "images.0.key"
  );
});

test("Complete published product accepted", async () => {
  await published().validate();
});

test("Publishing without description rejected", async () => {
  await rejectsField(
    published({ description: "" }),
    "description"
  );
});

test("Publishing without quantity rejected", async () => {
  await rejectsField(
    published({ netQuantity: "" }),
    "netQuantity"
  );
});

test("Publishing without GST configuration rejected", async () => {
  await rejectsField(
    published({ gstRate: null }),
    "gstRate"
  );
});

test("Publishing without primary image rejected", async () => {
  await rejectsField(
    published({ images: [] }),
    "images"
  );
});

test("Publishing without timestamp rejected", async () => {
  await rejectsField(
    published({ publishedAt: null }),
    "publishedAt"
  );
});

test("Publishing with zero selling price rejected", async () => {
  await rejectsField(
    published({ sellingPrice: 0 }),
    "sellingPrice"
  );
});

test("Archived product accepted", async () => {
  await fixture({ status: "archived" }).validate();
});

test("Cost price excluded from default queries", () => {
  assert.equal(
    Product.schema.path("costPrice").options.select,
    false
  );
});

test("Unique SKU and slug indexes declared", () => {
  const indexes = Product.schema.indexes();

  for (const field of ["sku", "slug"]) {
    assert.ok(
      indexes.some(([keys, options]) =>
        keys[field] === 1 && options.unique === true
      )
    );
  }
});
