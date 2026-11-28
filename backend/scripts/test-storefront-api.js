const assert = require("node:assert/strict");
const request = require("supertest");

const env = require("../src/config/env");
const app = require("../src/app");

const Product = require("../src/models/Product");
const Category = require("../src/models/Category");
const Collection = require("../src/models/Collection");

const {
  connectDatabase,
  disconnectDatabase
} = require("../src/config/database");

const base = `/api/${env.API_VERSION}/storefront`;

let passed = 0;

function check(label, operation) {
  operation();
  passed++;
  console.log(`PASS: ${label}`);
}

function checkPrivateFields(value) {
  if (!value || typeof value !== "object") return;

  const forbidden = new Set([
    "costPrice",
    "stockQuantity",
    "reservedQuantity",
    "lowStockThreshold",
    "combinationKey",
    "__v",
    "password",
    "passwordHash",
    "adminId",
    "refreshToken",
    "key",
    "_publicVariants",
    "_publicCategory"
  ]);

  for (const [key, item] of Object.entries(value)) {
    assert.ok(
      !forbidden.has(key),
      `Private field exposed: ${key}`
    );

    checkPrivateFields(item);
  }
}

async function get(path, query = {}, status = 200) {
  const response = await request(app)
    .get(`${base}${path}`)
    .query(query)
    .set("Origin", "http://localhost:5173");

  assert.equal(
    response.status,
    status,
    `${path}: ${response.body?.code || "Unexpected response"}`
  );

  return response;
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

  const simple = await Product.findOne({
    sku: "TEST-SERUM-001"
  }).lean();

  const draft = await Product.findOne({
    sku: "P7-SERUM-TEST"
  }).lean();

  assert.ok(simple);
  assert.ok(draft);
  assert.equal(simple.status, "published");
  assert.equal(draft.status, "draft");

  const categories = await get("/categories");

  check("Public categories without authentication", () => {
    assert.equal(categories.body.success, true);
    assert.ok(Array.isArray(categories.body.data.items));
  });

  for (const item of categories.body.data.items) {
    const category = await Category.findById(item.id).lean();

    assert.equal(category.isActive, true);

    if (category.parentId) {
      const parent = await Category.findById(
        category.parentId
      ).lean();

      assert.ok(parent);
      assert.equal(parent.isActive, true);
    }
  }

  check("Category visibility rules", () => {});

  const collections = await get("/collections");

  for (const item of collections.body.data.items) {
    const collection = await Collection.findById(
      item.id
    ).lean();

    assert.equal(collection.isActive, true);
  }

  check("Active collections only", () => {
    assert.equal(collections.body.success, true);
  });

  const listing = await get("/products");

  check("Public product listing", () => {
    assert.equal(listing.body.success, true);
    assert.ok(Array.isArray(listing.body.data.items));
  });

  check("Storefront CORS origin", () => {
    assert.equal(
      listing.headers["access-control-allow-origin"],
      "http://localhost:5173"
    );
  });

  check("Public response cache protection", () => {
    assert.equal(
      listing.headers["cache-control"],
      "no-store"
    );
  });

  const visible = listing.body.data.items;

  for (const item of visible) {
    const source = await Product.findById(item.id).lean();

    assert.equal(source.status, "published");
  }

  check("Only published products returned", () => {
    assert.ok(visible.some(
      item => item.id === String(simple._id)
    ));

    assert.ok(!visible.some(
      item => item.id === String(draft._id)
    ));
  });

  const detail = await get(`/products/${simple.slug}`);
  const item = detail.body.data.item;

  check("Published product details", () => {
    assert.equal(item.id, String(simple._id));
    assert.equal(item.price.min, simple.sellingPrice);
    assert.equal(item.price.max, simple.sellingPrice);

    assert.equal(
      item.inStock,
      simple.trackInventory === false ||
      simple.stockQuantity - (simple.reservedQuantity ?? 0) > 0
    );
  });

  await get(`/products/${draft.slug}`, {}, 404);

  check("Draft product direct access blocked", () => {});

  await get("/products/nonexistent-product-test", {}, 404);

  check("Unknown product returns 404", () => {});

  const draftSearch = await get("/products", {
    search: draft.sku
  });

  check("Draft product search blocked", () => {
    assert.equal(draftSearch.body.data.items.length, 0);
  });

  const variantSearch = await get("/products", {
    search: "P7-SERUM-15"
  });

  check("Draft variant SKU search blocked", () => {
    assert.equal(variantSearch.body.data.items.length, 0);
  });

  const search = await get("/products", {
    search: simple.sku
  });

  check("Published SKU search", () => {
    assert.ok(search.body.data.items.some(
      item => item.id === String(simple._id)
    ));
  });

  const category = await Category.findById(
    simple.categoryId
  ).lean();

  const categoryResult = await get("/products", {
    category: category.slug
  });

  check("Category filter", () => {
    assert.ok(categoryResult.body.data.items.some(
      item => item.id === String(simple._id)
    ));
  });

  if (category.parentId) {
    const parent = await Category.findById(
      category.parentId
    ).lean();

    const result = await get("/products", {
      category: parent.slug
    });

    check("Parent category includes child products", () => {
      assert.ok(result.body.data.items.some(
        item => item.id === String(simple._id)
      ));
    });
  }

  const priceResult = await get("/products", {
    minPrice: String(simple.sellingPrice),
    maxPrice: String(simple.sellingPrice)
  });

  check("Price range filter", () => {
    assert.ok(priceResult.body.data.items.some(
      item => item.id === String(simple._id)
    ));
  });

  const stockResult = await get("/products", {
    inStock: "true"
  });

  check("In-stock filter", () => {
    assert.ok(stockResult.body.data.items.every(
      item => item.inStock === true
    ));
  });

  for (const sort of [
    "newest",
    "price-asc",
    "price-desc",
    "name-asc",
    "name-desc"
  ]) {
    const result = await get("/products", { sort });

    check(`Sort accepted: ${sort}`, () => {
      assert.equal(result.body.success, true);
    });
  }

  const page = await get("/products", {
    page: "1",
    limit: "1"
  });

  check("Pagination", () => {
    assert.ok(page.body.data.items.length <= 1);
    assert.equal(page.body.data.pagination.limit, 1);
  });

  for (const query of [
    { status: "draft" },
    { limit: "10000" },
    { sort: "costPrice" },
    { minPrice: "100", maxPrice: "10" },
    { page: "0" },
    { featured: "invalid" }
  ]) {
    await get("/products", query, 400);

    check(`Invalid query blocked: ${JSON.stringify(query)}`, () => {});
  }

  check("No private fields in public responses", () => {
    for (const response of [
      categories,
      collections,
      listing,
      detail,
      search,
      categoryResult,
      priceResult,
      stockResult
    ]) {
      checkPrivateFields(response.body);
    }
  });

  assert.ok(item.images.length > 0, "No signed product images");

  const image = item.images.find(image => image.isPrimary);

  assert.ok(image, "Primary image unavailable");

  const url = new URL(image.url);

  check("Secure signed S3 image URL", () => {
    assert.equal(url.protocol, "https:");
    assert.ok(url.searchParams.has("X-Amz-Signature"));
    assert.ok(url.searchParams.has("X-Amz-Expires"));
  });

  const imageResponse = await fetch(image.url, {
    signal: AbortSignal.timeout(20000),
    redirect: "error"
  });

  check("Actual S3 image accessible", () => {
    assert.equal(imageResponse.status, 200);
    assert.ok(
      imageResponse.headers.get("content-type")
        ?.startsWith("image/")
    );
  });

  await imageResponse.body?.cancel();

  const mutation = await request(app)
    .post(`${base}/products`)
    .send({ name: "Unauthorized product" });

  check("Public product creation unavailable", () => {
    assert.ok([404, 405].includes(mutation.status));
  });

  const admin = await request(app)
    .get(`/api/${env.API_VERSION}/admin/products`);

  check("Admin API remains protected", () => {
    assert.equal(admin.status, 401);
  });

  console.log("\nActual public product:");

  console.table([{
    name: item.name,
    type: item.productType,
    price: item.price.min / 100,
    inStock: item.inStock,
    images: item.images.length
  }]);

  console.log(`\nLIVE STOREFRONT CHECKS: ${passed} PASSED`);
  console.log("Database verification was read-only");
}

main()
  .catch(error => {
    console.error("Storefront verification failed:", error.message);
    process.exitCode = 1;
  })
  .finally(async () => {
    await disconnectDatabase();
  });
