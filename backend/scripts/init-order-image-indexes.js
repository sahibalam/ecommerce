const assert = require("node:assert/strict");
const mongoose = require("mongoose");

const env = require("../src/config/env");
const db = require("../src/config/database");

const Order = require("../src/models/Order");
const Hold = require("../src/models/CheckoutReservation");

const definitions = [
  {
    model: Order,
    key: {
      "items.imageSnapshot.key": 1
    },
    options: {
      sparse: true
    }
  },
  {
    model: Hold,
    key: {
      status: 1,
      "snapshot.items.imageSnapshot.key": 1
    },
    options: {}
  }
];

function sameKey(a, b) {
  return JSON.stringify(a) === JSON.stringify(b);
}

function matches(index, definition) {
  return (
    sameKey(index.key, definition.key) &&
    Boolean(index.sparse) ===
      Boolean(definition.options.sparse) &&
    !index.unique &&
    !index.partialFilterExpression &&
    !index.hidden &&
    index.expireAfterSeconds === undefined
  );
}

async function main() {
  assert.equal(env.NODE_ENV, "development");

  assert.equal(
    env.MONGODB_DB_NAME,
    "beauty_ecommerce_dev"
  );

  assert.equal(
    new URL(env.MONGODB_URI).username,
    "beauty_ecommerce_dev_user"
  );

  await db.connectDatabase();

  assert.equal(
    mongoose.connection.name,
    "beauty_ecommerce_dev"
  );

  console.log("PASS: Development database verified");

  const before = new Map();

  // Validate both definitions before creating either index.
  for (const definition of definitions) {
    const { model, key, options } = definition;

    const declared = model.schema.indexes().some(
      ([fields, settings]) =>
        sameKey(fields, key) &&
        Boolean(settings.sparse) ===
          Boolean(options.sparse)
    );

    assert.ok(
      declared,
      "Required schema index is not declared"
    );

    const indexes =
      await model.collection.indexes();

    before.set(model.modelName, indexes);

    const sameKeyIndexes = indexes.filter(
      index => sameKey(index.key, key)
    );

    assert.ok(
      sameKeyIndexes.every(
        index => matches(index, definition)
      ),
      "Conflicting existing index; manual review required"
    );
  }

  const countsBefore = {
    orders: await Order.countDocuments(),
    reservations: await Hold.countDocuments()
  };

  console.log("\n===== DOCUMENT COUNTS BEFORE =====");
  console.table(countsBefore);

  console.log("\n===== CREATE REQUIRED INDEXES =====");

  for (const definition of definitions) {
    const { model, key, options } = definition;

    const existing = before
      .get(model.modelName)
      .find(index => matches(index, definition));

    if (existing) {
      console.log(
        "ALREADY AVAILABLE:",
        existing.name
      );

      continue;
    }

    const name = await model.collection.createIndex(
      key,
      options
    );

    console.log("CREATED:", name);
  }

  console.log("\n===== VERIFY ALL INDEXES =====");

  for (const definition of definitions) {
    const { model } = definition;

    const indexes =
      await model.collection.indexes();

    assert.ok(
      indexes.some(
        index => matches(index, definition)
      ),
      "Required image index missing"
    );

    for (const previous of before.get(model.modelName)) {
      const current = indexes.find(
        index => index.name === previous.name
      );

      assert.ok(
        current,
        "Existing index missing: " + previous.name
      );

      assert.deepEqual(current, previous);
    }

    console.log(
      "PASS:",
      model.modelName,
      "required index available"
    );

    console.log(
      "PASS:",
      model.modelName,
      "existing indexes preserved"
    );

    console.log(
      "Total indexes:",
      indexes.length
    );

    console.table(
      indexes.map(index => ({
        name: index.name,
        unique: Boolean(index.unique),
        sparse: Boolean(index.sparse)
      }))
    );
  }

  const countsAfter = {
    orders: await Order.countDocuments(),
    reservations: await Hold.countDocuments()
  };

  console.log("\n===== DOCUMENT COUNTS AFTER =====");

  console.table(countsAfter);

  assert.deepEqual(
    countsAfter,
    countsBefore,
    "Document counts changed during migration"
  );

  console.log("PASS: Document counts unchanged");
  console.log("PASS: Targeted image index migration");
}

main()
  .catch(error => {
    console.error(
      "MIGRATION FAILED:",
      error.name,
      error.code || "",
      error.message
    );

    process.exitCode = 1;
  })
  .finally(db.disconnectDatabase);
