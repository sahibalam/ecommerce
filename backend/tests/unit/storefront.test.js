const { test } = require("node:test");
const assert = require("node:assert/strict");

const validation = require(
  "../../src/validators/storefrontValidation"
);

const {
  availableQuantity,
  publicProduct,
  publicVariant,
  publicImages,
  publicCatalog
} = require(
  "../../src/services/storefrontPresentation"
);

const {
  buildProductPipeline
} = require(
  "../../src/services/storefrontService"
);

const productId = "aaaaaaaaaaaaaaaaaaaaaaaa";
const imageId = "bbbbbbbbbbbbbbbbbbbbbbbb";

function product(overrides = {}) {
  return {
    _id: productId,
    name: "Vitamin C Serum",
    slug: "vitamin-c-serum",
    productType: "simple",
    sku: "TEST-SERUM",
    mrp: 69900,
    sellingPrice: 49900,
    costPrice: 20000,
    stockQuantity: 50,
    reservedQuantity: 10,
    trackInventory: true,
    status: "published",
    __v: 4,
    ...overrides
  };
}

function variant(overrides = {}) {
  return {
    _id: imageId,
    sku: "SERUM-15",
    options: [{ name: "Size", value: "15 ml" }],
    mrp: 39900,
    sellingPrice: 29900,
    costPrice: 15000,
    stockQuantity: 20,
    reservedQuantity: 5,
    isActive: true,
    ...overrides
  };
}

test("Default product query", () => {
  const result = validation.parse(
    validation.productQuery, {}
  );

  assert.equal(result.page, 1);
  assert.equal(result.limit, 20);
  assert.equal(result.sort, "newest");
});

test("Default catalog pagination", () => {
  const result = validation.parse(
    validation.catalogQuery, {}
  );

  assert.equal(result.page, 1);
  assert.equal(result.limit, 50);
});

test("Valid query parameters are transformed", () => {
  const result = validation.parse(
    validation.productQuery,
    {
      page: "2",
      limit: "10",
      featured: "true",
      inStock: "false",
      minPrice: "29900",
      maxPrice: "99900",
      category: "Skincare"
    }
  );

  assert.equal(result.page, 2);
  assert.equal(result.limit, 10);
  assert.equal(result.featured, true);
  assert.equal(result.inStock, false);
  assert.equal(result.minPrice, 29900);
  assert.equal(result.maxPrice, 99900);
  assert.equal(result.category, "skincare");
});

for (const input of [
  { page: "0" },
  { page: "-1" },
  { page: "1001" },
  { limit: "51" },
  { limit: "1.5" },
  { limit: ["10", "20"] },
  { sort: "costPrice" },
  { status: "draft" },
  { status: "archived" },
  { costPrice: "true" },
  { featured: "yes" },
  { search: "x".repeat(101) },
  { category: "../admin" },
  { minPrice: "50000", maxPrice: "10000" },
  { minPrice: "-1" },
  { search: { $ne: "" } },
  { unknown: "value" }
]) {
  test(`Reject invalid query ${JSON.stringify(input)}`, () => {
    assert.throws(() =>
      validation.parse(validation.productQuery, input)
    );
  });
}

test("Available quantity excludes reservations", () => {
  assert.equal(availableQuantity(product()), 40);
});

test("Fully reserved stock is unavailable", () => {
  assert.equal(
    availableQuantity(product({ reservedQuantity: 50 })),
    0
  );
});

test("Invalid inventory fails closed", () => {
  for (const item of [
    { stockQuantity: -1 },
    { stockQuantity: 10, reservedQuantity: 11 },
    { stockQuantity: 10, reservedQuantity: -1 },
    { stockQuantity: "50" },
    { stockQuantity: 1.5 }
  ]) {
    assert.equal(availableQuantity(item), 0);
  }
});

test("Simple product pricing", () => {
  const item = publicProduct(product());

  assert.equal(item.price.min, 49900);
  assert.equal(item.price.max, 49900);
  assert.equal(item.price.minMrp, 69900);
  assert.equal(item.inStock, true);
});

test("Legacy product defaults to simple", () => {
  const item = publicProduct(
    product({ productType: undefined })
  );

  assert.equal(item.productType, "simple");
});

test("Simple product private fields excluded", () => {
  const item = publicProduct(product(), [], true);

  for (const key of [
    "costPrice",
    "stockQuantity",
    "reservedQuantity",
    "lowStockThreshold",
    "status",
    "__v",
    "barcode",
    "allowBackorders"
  ]) {
    assert.equal(key in item, false);
  }
});

test("Fully reserved product cannot be in stock", () => {
  const item = publicProduct(
    product({ reservedQuantity: 50 })
  );

  assert.equal(item.inStock, false);
});

test("Untracked product remains available", () => {
  const item = publicProduct(
    product({
      trackInventory: false,
      stockQuantity: 0,
      reservedQuantity: 0
    })
  );

  assert.equal(item.inStock, true);
});

test("Backorders do not override availability", () => {
  const item = publicProduct(
    product({
      stockQuantity: 0,
      reservedQuantity: 0,
      allowBackorders: true
    })
  );

  assert.equal(item.inStock, false);
});

test("Invalid product price is rejected", () => {
  assert.equal(
    publicProduct(product({ sellingPrice: 0 })),
    null
  );

  assert.equal(
    publicProduct(product({ sellingPrice: 99900 })),
    null
  );
});

test("Inactive variant is hidden", () => {
  assert.equal(
    publicVariant(variant({ isActive: false })),
    null
  );
});

test("Invalid variant price is hidden", () => {
  assert.equal(
    publicVariant(variant({ sellingPrice: 0 })),
    null
  );
});

test("Variant private fields excluded", () => {
  const item = publicVariant(variant());

  for (const key of [
    "costPrice",
    "stockQuantity",
    "reservedQuantity",
    "combinationKey",
    "__v",
    "isActive"
  ]) {
    assert.equal(key in item, false);
  }
});

test("Variable product price range excludes inactive variants", () => {
  const item = publicProduct(
    product({
      productType: "variable",
      _publicVariants: [
        variant(),
        variant({ sellingPrice: 49900, mrp: 69900 }),
        variant({
          sellingPrice: 9900,
          isActive: false
        })
      ]
    }),
    [],
    true
  );

  assert.equal(item.price.min, 29900);
  assert.equal(item.price.max, 49900);
  assert.equal(item.variants.length, 2);
});

test("Variable product without active variants is hidden", () => {
  assert.equal(
    publicProduct(product({
      productType: "variable",
      _publicVariants: [
        variant({ isActive: false })
      ]
    })),
    null
  );
});

test("Variable product with fully reserved variants", () => {
  const item = publicProduct(
    product({
      productType: "variable",
      _publicVariants: [
        variant({ reservedQuantity: 20 })
      ]
    })
  );

  assert.equal(item.inStock, false);
});

test("Product listing excludes detailed content", () => {
  const item = publicProduct(product({
    ingredients: "Example ingredients",
    description: "Detailed description"
  }));

  assert.equal("ingredients" in item, false);
  assert.equal("description" in item, false);
  assert.equal("variants" in item, false);
});

test("Public catalog excludes internal fields", () => {
  const item = publicCatalog({
    _id: productId,
    name: "Skincare",
    slug: "skincare",
    isActive: true,
    createdAt: new Date(),
    _parent: [{ privateField: true }]
  });

  assert.equal("isActive" in item, false);
  assert.equal("createdAt" in item, false);
  assert.equal("_parent" in item, false);
});

test("Image signing rejects cross-product keys", async () => {
  const calls = [];

  const images = await publicImages(
    product({
      images: [
        {
          _id: imageId,
          key: `products/${productId}/${imageId}.webp`,
          isPrimary: true
        },
        {
          _id: imageId,
          key: `products/${imageId}/${imageId}.webp`
        },
        {
          _id: imageId,
          key: `uploads/pending/${productId}/${imageId}`
        }
      ]
    }),
    async key => {
      calls.push(key);
      return "https://example.invalid/signed-image";
    },
    600
  );

  assert.equal(calls.length, 1);
  assert.equal(images.length, 1);
  assert.equal("key" in images[0], false);
});

test("Image signing failure does not expose storage errors", async () => {
  const images = await publicImages(
    product({
      images: [{
        _id: imageId,
        key: `products/${productId}/${imageId}.webp`,
        isPrimary: true
      }]
    }),
    async () => {
      throw new Error("Storage error");
    },
    600
  );

  assert.deepEqual(images, []);
});

test("Public pipeline requires published status", () => {
  const pipeline = buildProductPipeline({});

  assert.deepEqual(
    pipeline[0],
    { $match: { status: "published" } }
  );
});

test("Search escapes regular expression operators", () => {
  const pipeline = buildProductPipeline({
    search: ".*"
  });

  const search = pipeline.find(stage =>
    stage.$match?.$or?.some(item => item.name instanceof RegExp)
  );

  const expression = search.$match.$or[0].name;

  assert.equal(expression.test("Vitamin C"), false);
  assert.equal(expression.test(".*"), true);
});
