const {
  randomBytes,
  createHash
} = require("node:crypto");

const CheckoutSession =
  require("../models/CheckoutSession");

const CustomerAddress =
  require("../models/CustomerAddress");

const CatalogError =
  require("../utils/catalogError");

const {
  quoteCart
} = require("./cartPricingService");

const {
  getCart
} = require("./customerCartService");

const {
  getShippingSettings
} = require("./shippingSettingsService");

const {
  calculateShipping
} = require("./shippingCalculation");

const {
  customerAddressSchema
} = require("../validators/customerAddressValidation");

const CHECKOUT_TTL_MS = 15 * 60 * 1000;

function hash(value) {
  return createHash("sha256")
    .update(value)
    .digest("hex");
}

function cartItems(cart) {
  return cart.items.map(item => ({
    productId: String(item.productId),
    variantId: item.variantId
      ? String(item.variantId)
      : null,
    quantity: item.quantity
  }));
}

function fingerprint(cart, shippingRevision) {
  const items = cart.items.map(item => ({
    productId: String(item.productId),
    variantId: item.variantId
      ? String(item.variantId)
      : null,
    quantity: item.quantity,
    unitPrice: item.unitPrice,
    mrp: item.mrp,
    lineTotal: item.lineTotal,
    available: item.available
  })).sort((a, b) =>
    `${a.productId}:${a.variantId}`
      .localeCompare(
        `${b.productId}:${b.variantId}`
      )
  );

  return hash(JSON.stringify({
    items,
    subtotal: cart.subtotal,
    currency: cart.currency,
    revision: cart.revision ?? null,
    shippingRevision
  }));
}

function assertAvailable(cart) {
  if (
    !cart.canCheckout ||
    !cart.items.length ||
    cart.currency !== "INR"
  ) {
    throw new CatalogError(
      409,
      "CHECKOUT_CART_UNAVAILABLE",
      "Review your shopping bag before continuing."
    );
  }
}

function addressSnapshot(address) {
  const result = customerAddressSchema.safeParse({
    label: address.label,
    recipientName: address.recipientName,
    phoneNumber: address.phoneNumber,
    alternatePhoneNumber:
      address.alternatePhoneNumber || "",
    addressLine1: address.addressLine1,
    addressLine2: address.addressLine2,
    landmark: address.landmark || "",
    city: address.city,
    state: address.state,
    pincode: address.pincode,
    country: address.country || "India",
    isDefault: Boolean(address.isDefault)
  });

  if (!result.success) {
    throw new CatalogError(
      400,
      "INVALID_DELIVERY_ADDRESS",
      "Invalid delivery address."
    );
  }

  return result.data;
}

async function resolveAddress(customerId, input) {
  if (!input.savedAddressId) {
    return addressSnapshot(input.address);
  }

  const saved = await CustomerAddress.findOne({
    _id: input.savedAddressId,
    customerId
  }).lean();

  if (!saved) {
    throw new CatalogError(
      404,
      "CHECKOUT_ADDRESS_NOT_FOUND",
      "Delivery address not found."
    );
  }

  return addressSnapshot(saved);
}

async function createCheckout(customerId, input) {
  const cart = customerId
    ? await getCart(customerId)
    : await quoteCart(input.items);

  if (
    customerId &&
    cart.revision !== input.cartRevision
  ) {
    throw new CatalogError(
      409,
      "CHECKOUT_CART_CHANGED",
      "Your bag changed. Review it again."
    );
  }

  assertAvailable(cart);

  const address = await resolveAddress(
    customerId,
    input
  );

  const settings = await getShippingSettings();

  const totals = calculateShipping(
    cart.subtotal,
    settings
  );

  const token = randomBytes(32).toString("hex");

  const expiresAt = new Date(
    Date.now() + CHECKOUT_TTL_MS
  );

  await CheckoutSession.create({
    customerId,
    tokenHash: hash(token),
    email: input.email,
    deliveryAddress: address,

    whatsappOrderUpdates: {
      allowed: input.whatsappOrderUpdates === true,
      recordedAt: input.whatsappOrderUpdates === true ? new Date() : null,
      policyVersion: input.whatsappOrderUpdates === true ? "v1" : ""
    },
    communicationConsent: {
      crmConsent: input.crmConsent === true,
      marketingConsent:
        input.crmConsent === true &&
        input.marketingConsent === true,
      recordedAt: new Date(),
      policyVersion: "v1"
    },
    savedAddressId: input.savedAddressId || null,
    items: cartItems(cart),
    cartRevision: cart.revision ?? null,
    shippingRevision: settings.revision,
    fingerprint: fingerprint(
      cart,
      settings.revision
    ),
    subtotal: totals.subtotal,
    shippingCharge: totals.shippingCharge,
    totalPayable: totals.totalPayable,
    currency: "INR",
    expiresAt
  });

  return {
    token,
    expiresAt: expiresAt.toISOString(),
    address,
    cart,
    ...totals
  };
}

async function validateCheckout(customerId, token) {
  const session = await CheckoutSession.findOne({
    tokenHash: hash(token),
    customerId,
    status: "review",
    expiresAt: { $gt: new Date() }
  }).lean();

  if (!session) {
    throw new CatalogError(
      404,
      "CHECKOUT_SESSION_UNAVAILABLE",
      "Checkout expired or unavailable."
    );
  }

  const cart = customerId
    ? await getCart(customerId)
    : await quoteCart(session.items);

  assertAvailable(cart);

  const settings = await getShippingSettings();

  const totals = calculateShipping(
    cart.subtotal,
    settings
  );

  if (
    fingerprint(cart, settings.revision) !==
      session.fingerprint ||
    totals.totalPayable !== session.totalPayable
  ) {
    throw new CatalogError(
      409,
      "CHECKOUT_CHANGED",
      "Prices, availability or delivery policy changed. Review your order again."
    );
  }

  return {
    expiresAt: session.expiresAt.toISOString(),
    cart,
    ...totals
  };
}

module.exports = {
  createCheckout,
  validateCheckout,
  fingerprint,
  addressSnapshot,
  CHECKOUT_TTL_MS
};
