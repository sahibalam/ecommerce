const {
  bumpProductVersion
} = require("./productVersionService");

const Product = require("../models/Product");
const Variant = require("../models/ProductVariant");
const Reservation = require("../models/InventoryReservation");

const CatalogError = require("../utils/catalogError");

const {
  withCatalogTransaction
} = require("./catalogTransaction");

const {
  calculateMovement
} = require("./inventoryCalculation");

const {
  recordMovement
} = require("./inventoryService");

const {
  reserveInput,
  finalizeInput,
  getReservationDuration
} = require("../validators/reservationValidation");

const {
  assertSameReservation,
  resolveFinalization
} = require("./reservationLifecycle");

function fail(status, code, message) {
  throw new CatalogError(status, code, message);
}

function parse(schema, input) {
  const result = schema.safeParse(input);

  if (!result.success) {
    fail(
      400,
      "INVALID_RESERVATION_INPUT",
      "Invalid reservation input"
    );
  }

  return result.data;
}

async function loadTarget(
  productId,
  variantId,
  session,
  creating = false
) {
  const product = await Product.findById(productId)
    .session(session);

  if (!product) {
    fail(
      404,
      "PRODUCT_NOT_FOUND",
      "Product not found"
    );
  }

  if (creating && product.status !== "published") {
    fail(
      409,
      "PRODUCT_NOT_AVAILABLE",
      "Product is not available for purchase"
    );
  }

  if (!product.trackInventory) {
    fail(
      409,
      "INVENTORY_TRACKING_DISABLED",
      "Inventory tracking is disabled"
    );
  }

  let variant = null;

  if (product.productType === "variable") {
    if (!variantId) {
      fail(
        400,
        "VARIANT_REQUIRED",
        "Variant is required"
      );
    }

    variant = await Variant.findOne({
      _id: variantId,
      productId
    }).session(session);

    if (!variant) {
      fail(
        404,
        "VARIANT_NOT_FOUND",
        "Variant not found"
      );
    }

    if (creating && !variant.isActive) {
      fail(
        409,
        "VARIANT_NOT_AVAILABLE",
        "Variant is not available"
      );
    }
  } else if (variantId) {
    fail(
      400,
      "UNEXPECTED_VARIANT",
      "Simple product has no variants"
    );
  }

  return {
    product,
    variant,
    target: variant || product
  };
}

async function applyMovement(
  context,
  type,
  quantity,
  reason,
  operationId,
  session
) {
  const {
    product,
    variant,
    target
  } = context;

  const transition = calculateMovement(
    target,
    type,
    quantity
  );

  target.stockQuantity = transition.stockAfter;
  target.reservedQuantity = transition.reservedAfter;

  if (variant) {
    await variant.save({ session });
    await bumpProductVersion(product, session);
  } else {
    await product.save({ session });
  }

  await recordMovement({
    product,
    variant,
    transition,
    type,
    reason,
    operationId,
    session
  });

  return {
    stockQuantity: transition.stockAfter,
    reservedQuantity: transition.reservedAfter,
    availableQuantity: transition.availableAfter,
    productVersion: product.__v
  };
}

async function reserve(input) {
  const data = parse(reserveInput, input);
  const ttl = getReservationDuration();

  return withCatalogTransaction(async session => {
    const existing = await Reservation.findOne({
      reservationKey: data.reservationKey
    }).session(session);

    if (existing) {
      assertSameReservation(existing, data);

      if (
        existing.status !== "active" ||
        existing.expiresAt.getTime() <= Date.now()
      ) {
        fail(
          409,
          "RESERVATION_NOT_ACTIVE",
          "Use a new reservation key"
        );
      }

      return {
        reservation: existing.toObject(),
        alreadyApplied: true
      };
    }

    const context = await loadTarget(
      data.productId,
      data.variantId,
      session,
      true
    );

    const reservation = new Reservation({
      ...data,
      variantId: data.variantId ?? null,
      expiresAt: new Date(
        Date.now() + ttl * 1000
      )
    });

    await reservation.save({ session });

    const inventory = await applyMovement(
      context,
      "reserve",
      data.quantity,
      "Checkout stock reservation",
      "reservation:" + reservation._id + ":reserve",
      session
    );

    return {
      reservation: reservation.toObject(),
      inventory,
      alreadyApplied: false
    };
  });
}

async function finalize(input, action) {
  const data = parse(finalizeInput, input);

  return withCatalogTransaction(async session => {
    const reservation = await Reservation.findOne({
      reservationKey: data.reservationKey
    }).session(session);

    if (!reservation) {
      fail(
        404,
        "RESERVATION_NOT_FOUND",
        "Reservation not found"
      );
    }

    const now = new Date();

    const decision = resolveFinalization(
      reservation,
      action,
      now
    );

    if (decision.alreadyApplied) {
      return {
        reservation: reservation.toObject(),
        alreadyApplied: true
      };
    }

    const context = await loadTarget(
      reservation.productId,
      reservation.variantId,
      session
    );

    const inventory = await applyMovement(
      context,
      decision.movementType,
      reservation.quantity,
      "Reservation " + decision.status,
      "reservation:" + reservation._id + ":finalize",
      session
    );

    reservation.status = decision.status;
    reservation.finalizedAt = now;

    await reservation.save({ session });

    return {
      reservation: reservation.toObject(),
      inventory,
      alreadyApplied: false
    };
  });
}

async function consume(input) {
  return finalize(input, "consume");
}

async function release(input) {
  return finalize(input, "release");
}

async function expire(input) {
  return finalize(input, "expire");
}

async function expireDue({
  limit = 20,
  dryRun = true
} = {}) {
  if (
    !Number.isSafeInteger(limit) ||
    limit < 1 ||
    limit > 100 ||
    typeof dryRun !== "boolean"
  ) {
    fail(
      400,
      "INVALID_EXPIRY_OPTIONS",
      "Invalid expiry options"
    );
  }

  const items = await Reservation.find({
    status: "active",
    expiresAt: { $lte: new Date() }
  })
    .sort({ expiresAt: 1, _id: 1 })
    .limit(limit)
    .select("reservationKey")
    .lean();

  const result = {
    dryRun,
    candidates: items.length,
    expired: 0,
    skipped: 0,
    failed: 0
  };

  if (dryRun) return result;

  for (const item of items) {
    try {
      const outcome = await expire({
        reservationKey: item.reservationKey
      });

      if (outcome.alreadyApplied) {
        result.skipped++;
      } else {
        result.expired++;
      }
    } catch (error) {
      if ([
        "RESERVATION_ALREADY_FINALIZED",
        "RESERVATION_NOT_EXPIRED"
      ].includes(error.code)) {
        result.skipped++;
      } else {
        result.failed++;
      }
    }
  }

  return result;
}

module.exports = {
  reserve,
  consume,
  release,
  expire,
  expireDue
};
