const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const mongoose = require("mongoose");
const request = require("supertest");
const bcrypt = require("bcryptjs");

const env = require("../src/config/env");
const app = require("../src/app");

const {
  connectDatabase,
  disconnectDatabase
} = require("../src/config/database");

const Customer = require("../src/models/Customer");
const CustomerSession = require("../src/models/CustomerSession");
const CustomerAddress = require("../src/models/CustomerAddress");
const CustomerCart = require("../src/models/CustomerCart");
const Product = require("../src/models/Product");
const CheckoutSession = require("../src/models/CheckoutSession");
const ShippingSettings = require("../src/models/ShippingSettings");

const {
  quoteCart
} = require("../src/services/cartPricingService");

const ORIGIN = "http://localhost:5173";
const API = "/api/v1";
const GUEST = API + "/guest/checkout";
const REGISTERED = API + "/customer/checkout";

const runId = crypto.randomBytes(8).toString("hex");
const email = `checkout-${runId}@example.invalid`;

const password = crypto.randomBytes(24).toString("hex");

const customerIds = [];
const checkoutHashes = [];
const addressIds = [];

let originalShipping = null;
let shippingModified = false;
let originalCharge = 0;
let temporaryCharge = 0;
let passed = 0;

const address = {
  label: "Home",
  recipientName: "Checkout Test",
  phoneNumber: "+919876543210",
  alternatePhoneNumber: "",
  addressLine1: "Test Building",
  addressLine2: "Test Street",
  landmark: "",
  city: "Kolkata",
  state: "West Bengal",
  pincode: "700001",
  country: "India",
  isDefault: false
};

function hash(value) {
  return crypto
    .createHash("sha256")
    .update(value)
    .digest("hex");
}

function pass(name) {
  passed += 1;
  console.log(`PASS ${passed}: ${name}`);
}

function expectStatus(response, expected, name) {
  assert.equal(
    response.status,
    expected,
    `${name}: expected ${expected}, received ${
      response.status
    }, code=${
      response.body?.code || "none"
    }`
  );
}

function post(client, path, body, origin = ORIGIN) {
  return client
    .post(path)
    .set("Origin", origin)
    .set("Content-Type", "application/json")
    .send(body);
}

function rememberCheckout(response) {
  const checkout = response.body?.data?.checkout;

  if (checkout?.token) {
    checkoutHashes.push(hash(checkout.token));
  }

  return checkout;
}

async function createCustomer(suffix) {
  const customer = await Customer.create({
    firstName: "Checkout",
    lastName: "Test",
    username: `checkout_${runId}_${suffix}`,
    email: `checkout-${runId}-${suffix}@example.invalid`,
    phoneNumber: "",
    passwordHash: await bcrypt.hash(password, 12),
    role: "customer",
    isActive: true,
    emailVerified: false
  });

  customerIds.push(customer._id);

  const agent = request.agent(app);

  const response = await post(
    agent,
    API + "/customer/auth/login",
    {
      username: customer.username,
      password
    }
  );

  expectStatus(response, 200, "Fixture login");

  return { customer, agent };
}

async function createSavedAddress(customer) {
  const saved = await CustomerAddress.create({
    ...address,
    customerId: customer._id,
    isDefault: true
  });

  addressIds.push(saved._id);

  return saved;
}

async function getCart(agent) {
  const response = await agent
    .get(API + "/customer/cart")
    .set("Origin", ORIGIN);

  expectStatus(response, 200, "Get customer cart");

  return response.body.data.cart;
}

async function updateCart(agent, items) {
  const current = await getCart(agent);

  const response = await agent
    .put(API + "/customer/cart")
    .set("Origin", ORIGIN)
    .set("Content-Type", "application/json")
    .send({
      revision: current.revision,
      items
    });

  expectStatus(response, 200, "Update customer cart");

  return response.body.data.cart;
}

async function modifyShipping(values) {
  shippingModified = true;

  const result = await ShippingSettings.updateOne(
    { _id: "store" },
    {
      $set: values,
      $inc: { revision: 1 }
    }
  );

  assert.equal(result.matchedCount, 1);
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

  await connectDatabase();

  assert.equal(
    mongoose.connection.name,
    "beauty_ecommerce_dev"
  );

  originalShipping = await ShippingSettings
    .findById("store")
    .lean();

  assert.ok(originalShipping);
  assert.equal(originalShipping.enabled, true);
  originalCharge = originalShipping.standardCharge;

  assert.ok(Number.isSafeInteger(originalCharge));
  assert.ok(originalCharge >= 0);

  temporaryCharge = originalCharge === 7900
    ? 4900
    : 7900;

  console.log("Admin shipping charge:", originalCharge / 100);
  console.log("Temporary test charge:", temporaryCharge / 100);
  assert.equal(originalShipping.freeShippingEnabled, true);
  assert.equal(originalShipping.freeShippingThreshold, 99900);

  pass("Development database and shipping policy verified");

  const product = await Product.findOne({
    sku: "TEST-SERUM-001",
    status: "published",
    $or: [
      { productType: "simple" },
      { productType: { $exists: false } },
      { productType: null }
    ]
  }).lean();

  assert.ok(product, "Published test serum not found");

  const items = [{
    productId: String(product._id),
    variantId: null,
    quantity: 1
  }];

  const quote = await quoteCart(items);

  assert.equal(quote.canCheckout, true);
  assert.equal(quote.subtotal, 49900);

  pass("Existing test product available without stock modification");

  const guest = request(app);

  const input = {
    email,
    address,
    items
  };

  // 1. Valid guest checkout

  let response = await post(guest, GUEST, input);

  const guestCheckout = rememberCheckout(response);

  expectStatus(response, 200, "Guest checkout");

  assert.equal(guestCheckout.subtotal, 49900);
  assert.equal(guestCheckout.shippingCharge, originalCharge);
  assert.equal(guestCheckout.totalPayable, 49900 + originalCharge);

  pass("Guest checkout uses current admin shipping policy");

  // 2. Token storage

  const stored = await CheckoutSession
    .findOne({
      tokenHash: hash(guestCheckout.token)
    })
    .select("+tokenHash")
    .lean();

  assert.ok(stored);
  assert.equal(stored.customerId, null);
  assert.equal(stored.tokenHash, hash(guestCheckout.token));
  assert.notEqual(stored.tokenHash, guestCheckout.token);
  assert.equal(stored.token, undefined);

  const validity =
    new Date(stored.expiresAt).getTime() -
    new Date(stored.createdAt).getTime();

  assert.ok(validity > 0 && validity <= 900000);

  pass("Hashed token storage and 15-minute expiry");

  // 3. Validate active checkout

  response = await post(
    guest,
    GUEST + "/validate",
    { token: guestCheckout.token }
  );

  expectStatus(response, 200, "Active checkout");

  assert.equal(
    response.body.data.checkout.totalPayable,
    49900 + originalCharge
  );

  pass("Active guest checkout revalidation");

  // 4. Reject client manipulation

  for (const [name, extra] of [
    ["Client payable amount", { totalPayable: 1 }],
    ["Client shipping amount", { shippingCharge: 0 }],
    ["Client subtotal", { subtotal: 1 }],
    ["Client customer ID", { customerId: String(product._id) }],
    ["Client currency", { currency: "USD" }]
  ]) {
    response = await post(
      guest,
      GUEST,
      { ...input, ...extra }
    );

    rememberCheckout(response);

    expectStatus(response, 400, name);

    pass(name + " manipulation rejected");
  }

  response = await post(guest, GUEST, {
    ...input,
    items: [{
      ...items[0],
      unitPrice: 1
    }]
  });

  rememberCheckout(response);

  expectStatus(response, 400, "Line price injection");

  pass("Client line price injection rejected");

  // 5. Invalid checkout input

  for (const [name, changes] of [
    ["Empty cart", { items: [] }],
    ["Invalid email", { email: "invalid" }],
    ["Invalid PIN", {
      address: { ...address, pincode: "123" }
    }],
    ["Invalid country", {
      address: { ...address, country: "USA" }
    }],
    ["Invalid quantity", {
      items: [{ ...items[0], quantity: 0 }]
    }],
    ["Excessive quantity", {
      items: [{ ...items[0], quantity: 11 }]
    }]
  ]) {
    response = await post(
      guest,
      GUEST,
      { ...input, ...changes }
    );

    rememberCheckout(response);

    expectStatus(response, 400, name);

    pass(name + " rejected");
  }

  // 6. Origin and authentication protection

  response = await post(
    guest,
    GUEST,
    input,
    "https://untrusted.example.invalid"
  );

  rememberCheckout(response);

  expectStatus(response, 403, "Untrusted origin");

  pass("Untrusted browser origin rejected");

  response = await post(
    guest,
    REGISTERED,
    {
      email,
      address,
      cartRevision: 0
    }
  );

  rememberCheckout(response);

  expectStatus(response, 401, "Unauthenticated checkout");

  pass("Unauthenticated registered checkout rejected");

  // 7. Invalid and unknown tokens

  response = await post(
    guest,
    GUEST + "/validate",
    { token: "invalid" }
  );

  expectStatus(response, 400, "Malformed token");

  pass("Malformed checkout token rejected");

  response = await post(
    guest,
    GUEST + "/validate",
    { token: crypto.randomBytes(32).toString("hex") }
  );

  expectStatus(response, 404, "Unknown token");

  pass("Unknown checkout token rejected");

  // 8. Expired token

  await CheckoutSession.updateOne(
    { tokenHash: hash(guestCheckout.token) },
    {
      $set: {
        expiresAt: new Date(Date.now() - 1000)
      }
    }
  );

  response = await post(
    guest,
    GUEST + "/validate",
    { token: guestCheckout.token }
  );

  expectStatus(response, 404, "Expired token");

  pass("Expired checkout rejected without waiting for TTL cleanup");

  // 9. Registered customers

  const a = await createCustomer("a");
  const b = await createCustomer("b");

  const addressA = await createSavedAddress(a.customer);
  const addressB = await createSavedAddress(b.customer);

  const cartA = await updateCart(a.agent, items);

  const customerInput = {
    email: a.customer.email,
    savedAddressId: String(addressA._id),
    cartRevision: cartA.revision
  };

  response = await post(
    a.agent,
    REGISTERED,
    customerInput
  );

  const registered = rememberCheckout(response);

  expectStatus(response, 200, "Registered checkout");

  assert.equal(registered.totalPayable, 49900 + originalCharge);

  pass("Registered checkout with owned saved address");

  response = await post(
    a.agent,
    REGISTERED + "/validate",
    { token: registered.token }
  );

  expectStatus(response, 200, "Owner validation");

  pass("Checkout owner can validate session");

  // 10. Cross-customer session access

  response = await post(
    b.agent,
    REGISTERED + "/validate",
    { token: registered.token }
  );

  expectStatus(response, 404, "Cross-customer token");

  pass("Another customer cannot access checkout");

  response = await post(
    guest,
    GUEST + "/validate",
    { token: registered.token }
  );

  expectStatus(response, 404, "Registered token on guest API");

  pass("Registered checkout cannot be accessed as guest");

  // 11. Saved address ownership

  response = await post(
    a.agent,
    REGISTERED,
    {
      ...customerInput,
      savedAddressId: String(addressB._id)
    }
  );

  rememberCheckout(response);

  expectStatus(response, 404, "Foreign address");

  pass("Another customer's saved address rejected");

  response = await post(
    a.agent,
    REGISTERED,
    {
      ...customerInput,
      address
    }
  );

  rememberCheckout(response);

  expectStatus(response, 400, "Conflicting address sources");

  pass("Multiple delivery address sources rejected");

  // 12. Stale cart revision

  response = await post(
    a.agent,
    REGISTERED,
    {
      ...customerInput,
      cartRevision: cartA.revision + 100
    }
  );

  rememberCheckout(response);

  expectStatus(response, 409, "Stale cart revision");

  pass("Incorrect cart revision rejected");

  await updateCart(a.agent, [{
    ...items[0],
    quantity: 2
  }]);

  response = await post(
    a.agent,
    REGISTERED + "/validate",
    { token: registered.token }
  );

  expectStatus(response, 409, "Changed cart");

  pass("Cart changes invalidate existing checkout");

  // 13. Free shipping threshold

  response = await post(guest, GUEST, {
    ...input,
    items: [{ ...items[0], quantity: 2 }]
  });

  let checkout = rememberCheckout(response);

  expectStatus(response, 200, "Below threshold");

  assert.equal(checkout.subtotal, 99800);
  assert.equal(checkout.shippingCharge, originalCharge);
  assert.equal(checkout.totalPayable, 99800 + originalCharge);

  pass("Rs.998 subtotal does not qualify for free shipping");

  response = await post(guest, GUEST, {
    ...input,
    items: [{ ...items[0], quantity: 3 }]
  });

  checkout = rememberCheckout(response);

  expectStatus(response, 200, "Above threshold");

  assert.equal(checkout.subtotal, 149700);
  assert.equal(checkout.shippingCharge, 0);
  assert.equal(checkout.totalPayable, 149700);

  pass("Rs.1497 subtotal qualifies for free shipping");

  // 14. Shipping policy change

  response = await post(guest, GUEST, input);

  const beforeChange = rememberCheckout(response);

  expectStatus(response, 200, "Before shipping change");

  await modifyShipping({
    standardCharge: temporaryCharge
  });

  response = await post(
    guest,
    GUEST + "/validate",
    { token: beforeChange.token }
  );

  expectStatus(response, 409, "Stale shipping policy");

  pass("Old checkout rejected after shipping policy change");

  response = await post(guest, GUEST, input);

  checkout = rememberCheckout(response);

  expectStatus(response, 200, "Updated shipping policy");

  assert.equal(checkout.shippingCharge, temporaryCharge);
  assert.equal(checkout.totalPayable, 49900 + temporaryCharge);

  pass("New checkout uses latest shipping policy");

  // 15. Disabled delivery

  await modifyShipping({ enabled: false });

  response = await post(guest, GUEST, input);

  rememberCheckout(response);

  expectStatus(response, 409, "Disabled delivery");

  pass("Disabled delivery blocks new checkout");

  response = await post(
    guest,
    GUEST + "/validate",
    { token: checkout.token }
  );

  expectStatus(response, 409, "Disabled delivery revalidation");

  pass("Disabled delivery blocks existing checkout revalidation");
}

async function cleanup() {
  const failures = [];

  async function safely(name, operation) {
    try {
      await operation();
      console.log("CLEANUP PASS:", name);
    } catch (error) {
      failures.push(name);
      console.error(
        "CLEANUP FAILED:",
        name,
        error.name
      );
    }
  }

  if (shippingModified && originalShipping) {
    await safely("Restore original shipping policy", async () => {
      await ShippingSettings.updateOne(
        { _id: "store" },
        {
          $set: {
            enabled: originalShipping.enabled,
            standardCharge: originalShipping.standardCharge,
            freeShippingEnabled:
              originalShipping.freeShippingEnabled,
            freeShippingThreshold:
              originalShipping.freeShippingThreshold
          },
          $inc: { revision: 1 }
        }
      );

      const restored = await ShippingSettings
        .findById("store")
        .lean();

      assert.equal(restored.enabled, true);
      assert.equal(restored.standardCharge, originalCharge);
      assert.equal(restored.freeShippingEnabled, true);
      assert.equal(restored.freeShippingThreshold, 99900);
    });
  }

  await safely("Temporary checkout sessions", async () => {
    await CheckoutSession.deleteMany({
      $or: [
        { tokenHash: { $in: checkoutHashes } },
        { email },
        { customerId: { $in: customerIds } }
      ]
    });
  });

  await safely("Temporary addresses", async () => {
    await CustomerAddress.deleteMany({
      _id: { $in: addressIds },
      customerId: { $in: customerIds }
    });
  });

  await safely("Temporary carts", async () => {
    await CustomerCart.deleteMany({
      customerId: { $in: customerIds }
    });
  });

  await safely("Temporary authentication sessions", async () => {
    await CustomerSession.deleteMany({
      customerId: { $in: customerIds }
    });
  });

  await safely("Temporary customer accounts", async () => {
    await Customer.deleteMany({
      _id: { $in: customerIds }
    });
  });

  assert.equal(
    failures.length,
    0,
    "One or more cleanup operations failed"
  );
}

async function run() {
  let failure = null;

  try {
    await main();
  } catch (error) {
    failure = error;
    console.error("TEST FAILED:", error.message);
  } finally {
    if (mongoose.connection.readyState === 1) {
      try {
        await cleanup();
      } catch (error) {
        failure = failure || error;
      }
    }

    await disconnectDatabase();
  }

  if (failure) {
    process.exitCode = 1;
    return;
  }

  console.log("\n========================================");
  console.log(`${passed} LIVE CHECKOUT SECURITY TESTS PASSED`);
  console.log("ORIGINAL SHIPPING POLICY RESTORED");
  console.log("TEMPORARY TEST FIXTURES REMOVED");
  console.log("========================================");
}

run().catch(error => {
  console.error(error.name, error.message);
  process.exitCode = 1;
});
