const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const mongoose = require("mongoose");

const env = require("../src/config/env");

const {
  connectDatabase,
  disconnectDatabase
} = require("../src/config/database");

const Product = require("../src/models/Product");
const Category = require("../src/models/Category");
const Admin = require("../src/models/Admin");
const Variant = require("../src/models/ProductVariant");
const Movement = require("../src/models/InventoryMovement");
const Reservation = require("../src/models/InventoryReservation");

const products = require("../src/services/productService");
const variants = require("../src/services/productVariantService");
const inventory = require("../src/services/inventoryService");
const reservations = require("../src/services/inventoryReservationService");

const {
  getSummary
} = require("../src/services/inventorySummaryService");

const prefix = "P7TEST-" + crypto.randomBytes(6).toString("hex").toUpperCase();

const fixtureIds = [];

let passed = 0;
let databaseVerified = false;

function pass(message) {
  passed++;
  console.log("PASS:", message);
}

async function version(id) {
  const item = await Product.findById(id).lean();
  assert.ok(item);
  return item.__v;
}

async function createProduct(categoryId, suffix, stock, adminId) {
  const item = await products.create({
    name: "Temporary inventory test " + suffix,
    sku: prefix + "-" + suffix,
    slug: (prefix + "-" + suffix).toLowerCase(),
    categoryId: String(categoryId),
    mrp: 50000,
    sellingPrice: 40000,
    stockQuantity: stock,
    trackInventory: true,
    allowBackorders: false
  }, adminId);

  fixtureIds.push(item._id);

  return item;
}

function adjustment(type, quantity, extra = {}) {
  return {
    type,
    quantity,
    reason: "Temporary integration test",
    operationId: crypto.randomUUID(),
    ...extra
  };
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

  databaseVerified = true;

  const category = await Category.findOne({
    isActive: true
  }).lean();

  const admin = await Admin.findOne({
    role: "owner",
    isActive: true
  }).lean();

  assert.ok(category, "An active category is required");
  assert.ok(admin, "An active owner is required");

  const adminId = String(admin._id);

  console.log("Fixture prefix:", prefix);

  const simple = await createProduct(
    category._id, "SIMPLE", 10, adminId
  );

  const simpleId = String(simple._id);

  let summary = await getSummary(simpleId);

  assert.equal(summary.stockQuantity, 10);
  assert.equal(summary.reservedQuantity, 0);
  assert.equal(summary.availableQuantity, 10);

  pass("Simple product opening stock");

  const opening = await Movement.findOne({
    productId: simpleId,
    type: "opening"
  }).lean();

  assert.ok(opening);
  assert.equal(opening.stockAfter, 10);
  assert.equal(String(opening.adminId), adminId);

  pass("Opening stock ledger and admin attribution");

  const restock = adjustment("restock", 5);

  const originalVersion = await version(simpleId);

  const added = await inventory.adjust(
    simpleId,
    restock,
    originalVersion,
    adminId
  );

  assert.equal(added.stockQuantity, 15);
  assert.equal(added.productVersion, originalVersion + 1);

  pass("Transactional restock and version increment");

  const replay = await inventory.adjust(
    simpleId,
    restock,
    originalVersion,
    adminId
  );

  assert.equal(replay.alreadyApplied, true);

  assert.equal(
    (await getSummary(simpleId)).stockQuantity,
    15
  );

  assert.equal(
    await Movement.countDocuments({
      operationId: restock.operationId
    }),
    1
  );

  pass("Duplicate adjustment does not increase stock");

  await assert.rejects(
    inventory.adjust(
      simpleId,
      { ...restock, quantity: 6 },
      await version(simpleId),
      adminId
    ),
    { code: "INVENTORY_OPERATION_CONFLICT" }
  );

  pass("Changed operation replay rejected");

  await assert.rejects(
    inventory.adjust(
      simpleId,
      adjustment("restock", 1),
      originalVersion,
      adminId
    ),
    { code: "PRODUCT_UPDATE_CONFLICT" }
  );

  pass("Stale inventory version rejected");

  const beforeFailure = await version(simpleId);

  const movementCount = await Movement.countDocuments({
    productId: simpleId
  });

  await assert.rejects(
    inventory.adjust(
      simpleId,
      adjustment("damage", -100),
      beforeFailure,
      adminId
    )
  );

  assert.equal(
    (await getSummary(simpleId)).stockQuantity,
    15
  );

  assert.equal(await version(simpleId), beforeFailure);

  assert.equal(
    await Movement.countDocuments({
      productId: simpleId
    }),
    movementCount
  );

  pass("Failed adjustment leaves stock and ledger unchanged");

  const concurrentVersion = await version(simpleId);

  const concurrent = await Promise.allSettled([
    inventory.adjust(
      simpleId,
      adjustment("restock", 2),
      concurrentVersion,
      adminId
    ),
    inventory.adjust(
      simpleId,
      adjustment("restock", 2),
      concurrentVersion,
      adminId
    )
  ]);

  assert.equal(
    concurrent.filter(item =>
      item.status === "fulfilled"
    ).length,
    1
  );

  const rejected = concurrent.find(
    item => item.status === "rejected"
  );

  assert.equal(
    rejected.reason.code,
    "PRODUCT_UPDATE_CONFLICT"
  );

  assert.equal(
    (await getSummary(simpleId)).stockQuantity,
    17
  );

  pass("Concurrent stock adjustments prevent stale writes");

  await products.update(
    simpleId,
    { stockQuantity: 20 },
    await version(simpleId),
    adminId
  );

  assert.equal(
    (await getSummary(simpleId)).stockQuantity,
    20
  );

  assert.ok(await Movement.exists({
    productId: simpleId,
    type: "adjustment",
    stockBefore: 17,
    stockAfter: 20,
    adminId
  }));

  pass("Legacy product editor records inventory movement");

  const parent = await createProduct(
    category._id, "VARIABLE", 0, adminId
  );

  const parentId = String(parent._id);

  const converted = await variants.convertToVariable(
    parentId,
    await version(parentId)
  );

  assert.equal(converted.item.productType, "variable");

  pass("Simple-to-variable conversion");

  const variantInput = {
    sku: prefix + "-30ML",
    options: [{ name: "Size", value: "30ml" }],
    mrp: 50000,
    sellingPrice: 40000,
    openingStock: 10,
    isActive: true
  };

  const beforeVariant = await version(parentId);

  const created = await variants.create(
    parentId,
    variantInput,
    beforeVariant,
    adminId
  );

  const variantId = String(created.item._id);

  assert.equal(created.item.stockQuantity, 10);
  assert.equal(created.productVersion, beforeVariant + 1);

  pass("Variant creation and parent version increment");

  assert.ok(await Movement.exists({
    productId: parentId,
    variantId,
    type: "opening",
    stockAfter: 10,
    adminId
  }));

  pass("Variant opening stock ledger");

  await assert.rejects(
    variants.create(
      parentId,
      {
        ...variantInput,
        options: [{ name: "Size", value: "50ml" }]
      },
      await version(parentId),
      adminId
    ),
    { code: "SKU_ALREADY_EXISTS" }
  );

  pass("Duplicate variant SKU rejected");

  await assert.rejects(
    variants.create(
      parentId,
      {
        ...variantInput,
        sku: simple.sku,
        options: [{ name: "Size", value: "50ml" }]
      },
      await version(parentId),
      adminId
    ),
    { code: "SKU_ALREADY_EXISTS" }
  );

  pass("Cross-product and variant SKU uniqueness");

  const updated = await variants.update(
    parentId,
    variantId,
    { sellingPrice: 39000 },
    await version(parentId)
  );

  assert.equal(updated.item.sellingPrice, 39000);

  pass("Variant pricing update");

  await inventory.adjust(
    parentId,
    adjustment("restock", 5, { variantId }),
    await version(parentId),
    adminId
  );

  summary = await getSummary(parentId);

  assert.equal(summary.stockQuantity, 15);
  assert.equal(summary.activeAvailableQuantity, 15);

  pass("Variant stock adjustment and aggregate summary");

  await assert.rejects(
    variants.remove(
      parentId,
      variantId,
      await version(parentId)
    ),
    { code: "VARIANT_DELETE_NOT_ALLOWED" }
  );

  pass("Variant with inventory history cannot be deleted");

  const history = await inventory.listMovements(
    parentId,
    { page: 1, limit: 20, variantId }
  );

  assert.equal(history.pagination.total, 2);

  pass("Variant inventory history");

  // Test fixture only:
  // Supply valid model metadata without creating S3 objects.
  // This does NOT test the real publishing service.

  const fixture = await Product.findById(parentId);

  fixture.description = "Temporary reservation fixture";
  fixture.netQuantity = "30ml";
  fixture.gstRate = 18;

  fixture.images = [{
    key: "products/" + parentId + "/fixture.webp",
    isPrimary: true,
    displayOrder: 0
  }];

  fixture.status = "published";
  fixture.publishedAt = new Date();

  await fixture.save();

  const reservationInput = {
    productId: parentId,
    variantId,
    reservationKey: prefix + "-RESERVE-1",
    quantity: 4
  };

  const reserved = await reservations.reserve(
    reservationInput
  );

  assert.equal(reserved.inventory.stockQuantity, 15);
  assert.equal(reserved.inventory.reservedQuantity, 4);
  assert.equal(reserved.inventory.availableQuantity, 11);

  pass("Live variant stock reservation");

  const reservedReplay = await reservations.reserve(
    reservationInput
  );

  assert.equal(reservedReplay.alreadyApplied, true);

  assert.equal(
    (await getSummary(parentId)).reservedQuantity,
    4
  );

  pass("Reservation replay is idempotent");

  await assert.rejects(
    reservations.reserve({
      ...reservationInput,
      reservationKey: prefix + "-EXCESS",
      quantity: 12
    })
  );

  assert.equal(
    await Reservation.countDocuments({
      reservationKey: prefix + "-EXCESS"
    }),
    0
  );

  assert.equal(
    (await getSummary(parentId)).reservedQuantity,
    4
  );

  pass("Insufficient stock rolls back reservation creation");

  const consumed = await reservations.consume({
    reservationKey: reservationInput.reservationKey
  });

  assert.equal(consumed.inventory.stockQuantity, 11);
  assert.equal(consumed.inventory.reservedQuantity, 0);

  pass("Reservation consumption deducts physical stock");

  const consumedReplay = await reservations.consume({
    reservationKey: reservationInput.reservationKey
  });

  assert.equal(consumedReplay.alreadyApplied, true);

  assert.equal(
    (await getSummary(parentId)).stockQuantity,
    11
  );

  pass("Duplicate consumption does not deduct stock twice");

  const checkout = await Promise.allSettled(
    [1, 2].map(number =>
      reservations.reserve({
        productId: parentId,
        variantId,
        reservationKey: prefix + "-RACE-" + number,
        quantity: 7
      })
    )
  );

  assert.equal(
    checkout.filter(item =>
      item.status === "fulfilled"
    ).length,
    1
  );

  summary = await getSummary(parentId);

  assert.equal(summary.stockQuantity, 11);
  assert.equal(summary.reservedQuantity, 7);
  assert.equal(summary.availableQuantity, 4);

  pass("Concurrent reservations prevent overselling");

  const winner = checkout.find(
    item => item.status === "fulfilled"
  ).value.reservation;

  const released = await reservations.release({
    reservationKey: winner.reservationKey
  });

  assert.equal(released.inventory.stockQuantity, 11);
  assert.equal(released.inventory.reservedQuantity, 0);
  assert.equal(released.inventory.availableQuantity, 11);

  pass("Reservation release restores availability");

  const releasedReplay = await reservations.release({
    reservationKey: winner.reservationKey
  });

  assert.equal(releasedReplay.alreadyApplied, true);

  pass("Duplicate release is idempotent");

  await assert.rejects(
    reservations.consume({
      reservationKey: winner.reservationKey
    }),
    { code: "RESERVATION_ALREADY_FINALIZED" }
  );

  pass("Released reservation cannot be consumed");

  console.log("\nTOTAL LIVE CHECKS PASSED:", passed);
}

async function cleanup() {
  if (!databaseVerified) return;

  // Recover fixture IDs even if product creation committed
  // before its response was returned.
  const discovered = await Product.find({
    sku: { $regex: "^" + prefix + "-" }
  }).select("_id").lean();

  const ids = [
    ...new Set([
      ...fixtureIds.map(String),
      ...discovered.map(item => String(item._id))
    ])
  ];

  if (!ids.length) return;

  const session = await mongoose.startSession();

  try {
    await session.withTransaction(async () => {
      const filter = { productId: { $in: ids } };

      await Reservation.deleteMany(filter, { session });
      await Movement.deleteMany(filter, { session });
      await Variant.deleteMany(filter, { session });

      await Product.deleteMany({
        _id: { $in: ids },
        sku: { $regex: "^" + prefix + "-" }
      }, { session });
    });

    assert.equal(
      await Product.countDocuments({
        sku: { $regex: "^" + prefix + "-" }
      }),
      0
    );

    for (const Model of [
      Variant, Movement, Reservation
    ]) {
      assert.equal(
        await Model.countDocuments({
          productId: { $in: ids }
        }),
        0
      );
    }

    console.log("Temporary fixture cleanup: PASS");
  } finally {
    await session.endSession();
  }
}

(async () => {
  try {
    await main();
  } catch (error) {
    console.error(
      "LIVE TEST FAILED:",
      error.name,
      error.code || "",
      error.message
    );

    process.exitCode = 1;
  } finally {
    try {
      await cleanup();
    } catch (error) {
      console.error(
        "CLEANUP FAILED:",
        prefix,
        error.name,
        error.code || ""
      );

      process.exitCode = 1;
    } finally {
      await disconnectDatabase();
    }
  }
})();
