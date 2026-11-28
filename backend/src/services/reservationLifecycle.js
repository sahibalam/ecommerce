const CatalogError = require("../utils/catalogError");

function fail(code, message) {
  throw new CatalogError(409, code, message);
}

function sameId(a, b) {
  return String(a ?? "").toLowerCase() ===
    String(b ?? "").toLowerCase();
}

function assertSameReservation(existing, input) {
  if (
    !sameId(existing.productId, input.productId) ||
    !sameId(existing.variantId, input.variantId) ||
    existing.quantity !== input.quantity
  ) {
    fail(
      "RESERVATION_KEY_CONFLICT",
      "Reservation key belongs to another request"
    );
  }
}

function resolveFinalization(
  reservation,
  action,
  now = new Date()
) {
  const desired = {
    consume: "consumed",
    release: "released",
    expire: "expired"
  }[action];

  if (!desired) {
    throw new CatalogError(
      400,
      "INVALID_RESERVATION_ACTION",
      "Invalid reservation action"
    );
  }

  if (reservation.status === desired) {
    return {
      alreadyApplied: true,
      status: desired
    };
  }

  if (reservation.status !== "active") {
    fail(
      "RESERVATION_ALREADY_FINALIZED",
      "Reservation has already been finalized"
    );
  }

  const expired =
    reservation.expiresAt.getTime() <= now.getTime();

  if (action === "consume" && expired) {
    fail(
      "RESERVATION_EXPIRED",
      "Reservation has expired"
    );
  }

  if (action === "expire" && !expired) {
    fail(
      "RESERVATION_NOT_EXPIRED",
      "Reservation has not expired"
    );
  }

  return {
    alreadyApplied: false,
    status: desired,
    movementType:
      action === "consume" ? "sale" : "release"
  };
}

module.exports = {
  assertSameReservation,
  resolveFinalization
};
