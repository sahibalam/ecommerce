const assert = require("node:assert/strict");

const env = require("../src/config/env");

const {
  connectDatabase,
  disconnectDatabase
} = require("../src/config/database");

const Product = require("../src/models/Product");
const ProductVariant = require("../src/models/ProductVariant");

const service = require("../src/services/productService");

let passed = 0;

function check(label, operation) {
  operation();
  passed++;
  console.log(`PASS: ${label}`);
}

async function main() {
  assert.equal(env.NODE_ENV, "development");
  assert.equal(env.MONGODB_DB_NAME, "beauty_ecommerce_dev");

  assert.equal(
    new URL(env.MONGODB_URI).username,
    "beauty_ecommerce_dev_user"
  );

  const connection = await connectDatabase();

  assert.equal(connection.name, "beauty_ecommerce_dev");

  const defaults = {
    page: 1,
    limit: 100,
    status: "all",
    sortBy: "createdAt",
    sortOrder: "desc"
  };

  const simple = await Product.findOne({
    sku: "TEST-SERUM-001"
  }).lean();

  const variable = await Product.findOne({
    sku: "P7-SERUM-TEST"
  }).lean();

  assert.ok(simple, "Existing simple product not found");
  assert.ok(variable, "Test variable product not found");

  const variants = await ProductVariant.find({
    productId: variable._id
  }).lean();

  const active = variants.filter(v => v.isActive);

  assert.ok(active.length > 0);

  const prices = active.map(v => v.sellingPrice);

  const available = active.reduce(
    (total, v) =>
      total + v.stockQuantity - (v.reservedQuantity ?? 0),
    0
  );

  const lowCount = active.filter(v =>
    v.stockQuantity - (v.reservedQuantity ?? 0)
      <= v.lowStockThreshold
  ).length;

  const result = await service.list(defaults);

  const simpleItem = result.items.find(
    p => String(p._id) === String(simple._id)
  );

  const variableItem = result.items.find(
    p => String(p._id) === String(variable._id)
  );

  check("Simple product remains accessible", () => {
    assert.ok(simpleItem);
    assert.equal(simpleItem.sellingPrice, simple.sellingPrice);
    assert.equal(simpleItem.stockQuantity, simple.stockQuantity);
    assert.equal(simpleItem.variantSummary, null);
  });

  check("Variable product listing", () => {
    assert.ok(variableItem);
    assert.equal(variableItem.productType, "variable");
    assert.ok(variableItem.variantSummary);
  });

  const summary = variableItem.variantSummary;

  check("Correct variant counts", () => {
    assert.equal(summary.variantCount, variants.length);
    assert.equal(summary.activeVariantCount, active.length);
  });

  check("Correct selling price range", () => {
    assert.equal(summary.minPrice, Math.min(...prices));
    assert.equal(summary.maxPrice, Math.max(...prices));
  });

  check("Correct MRP range", () => {
    assert.equal(summary.minMrp, Math.min(...active.map(v => v.mrp)));
    assert.equal(summary.maxMrp, Math.max(...active.map(v => v.mrp)));
  });

  check("Correct available stock", () => {
    assert.equal(summary.availableQuantity, available);
  });

  check("Correct low-stock count", () => {
    assert.equal(summary.lowStockVariantCount, lowCount);
  });

  check("Private cost data excluded from listing", () => {
    for (const item of result.items) {
      assert.equal("costPrice" in item, false);
      assert.equal("_listingVariants" in item, false);
      assert.equal("_activeVariants" in item, false);
    }
  });

  for (const variant of variants) {
    const search = await service.list({
      ...defaults,
      search: variant.sku
    });

    check(`Variant SKU search: ${variant.sku}`, () => {
      assert.ok(search.items.some(
        p => String(p._id) === String(variable._id)
      ));
    });
  }

  const detail = await service.getById(
    String(variable._id)
  );

  check("Product detail summary matches listing", () => {
    assert.deepEqual(detail.variantSummary, summary);
    assert.equal(detail.__v, variable.__v);
  });

  for (const sortBy of ["sellingPrice", "stockQuantity"]) {
    for (const sortOrder of ["asc", "desc"]) {
      const sorted = await service.list({
        ...defaults,
        sortBy,
        sortOrder
      });

      const values = sorted.items.map(p => {
        if (sortBy === "sellingPrice") {
          return p.productType === "variable"
            ? p.variantSummary?.minPrice
            : p.sellingPrice;
        }

        return p.productType === "variable"
          ? p.variantSummary?.availableQuantity
          : p.trackInventory === false
            ? null
            : p.stockQuantity - (p.reservedQuantity ?? 0);
      }).filter(v => v != null);

      check(`${sortBy}: ${sortOrder}`, () => {
        for (let i = 1; i < values.length; i++) {
          assert.ok(
            sortOrder === "asc"
              ? values[i - 1] <= values[i]
              : values[i - 1] >= values[i]
          );
        }
      });
    }
  }

  const full = await service.list({
    ...defaults,
    sortBy: "sellingPrice",
    sortOrder: "asc"
  });

  const first = await service.list({
    ...defaults,
    limit: 1,
    sortBy: "sellingPrice",
    sortOrder: "asc"
  });

  const second = await service.list({
    ...defaults,
    page: 2,
    limit: 1,
    sortBy: "sellingPrice",
    sortOrder: "asc"
  });

  check("Sorting occurs before pagination", () => {
    assert.equal(
      String(first.items[0]._id),
      String(full.items[0]._id)
    );

    assert.equal(
      String(second.items[0]._id),
      String(full.items[1]._id)
    );
  });

  const category = await service.list({
    ...defaults,
    categoryId: String(variable.categoryId)
  });

  check("Category filter preserves variable products", () => {
    assert.ok(category.items.some(
      p => String(p._id) === String(variable._id)
    ));
  });

  console.log("\nActual database results:");

  console.table([
    {
      product: simple.name,
      type: "simple",
      price: simple.sellingPrice / 100,
      available:
        simple.stockQuantity - (simple.reservedQuantity ?? 0)
    },
    {
      product: variable.name,
      type: "variable",
      price: `${summary.minPrice / 100}-${summary.maxPrice / 100}`,
      available: summary.availableQuantity
    }
  ]);

  console.log(`\nLIVE LISTING CHECKS: ${passed} PASSED`);
  console.log("Read-only verification: no database writes");
}

main()
  .catch(error => {
    console.error("Listing verification failed:", error.message);
    process.exitCode = 1;
  })
  .finally(async () => {
    await disconnectDatabase();
  });
