const assert = require("node:assert/strict");
const fs = require("node:fs");

const env = require("../src/config/env");
const db = require("../src/config/database");

const Product = require("../src/models/Product");
const Payment = require("../src/models/PaymentAttempt");
const Order = require("../src/models/Order");
const Hold = require("../src/models/CheckoutReservation");
const Reservation = require("../src/models/InventoryReservation");
const Movement = require("../src/models/InventoryMovement");
const Shipping = require("../src/models/ShippingSettings");

const {
  getRazorpayClient
} = require("../src/services/razorpayClient");

const SKU = "TEST-SERUM-001";
const baselineFile = ".payment-test-baseline.json";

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

  assert.equal(process.env.RAZORPAY_MODE, "test");

  await db.connectDatabase();

  const product = await Product.findOne({
    sku: SKU
  }).lean();

  assert.ok(product, "Test product not found");

  const shipping = await Shipping.findById(
    "store"
  ).lean();

  assert.ok(shipping);

  if (process.argv.includes("--before")) {
    assert.equal(product.status, "published");
    assert.equal(product.productType, "simple");
    assert.equal(product.trackInventory, true);
    assert.equal(product.reservedQuantity, 0);
    assert.ok(product.stockQuantity >= 2);
    assert.equal(shipping.enabled, true);

    const subtotal = product.sellingPrice;

    const shippingCharge =
      shipping.freeShippingEnabled &&
      subtotal >= shipping.freeShippingThreshold
        ? 0
        : shipping.standardCharge;

    const baseline = {
      startedAt: new Date().toISOString(),
      productId: String(product._id),
      stock: product.stockQuantity,
      reserved: product.reservedQuantity,
      subtotal,
      shippingCharge,
      total: subtotal + shippingCharge,
      shippingRevision: shipping.revision,
      orders: await Order.countDocuments(),
      payments: await Payment.countDocuments()
    };

    fs.writeFileSync(
      baselineFile,
      JSON.stringify(baseline, null, 2)
    );

    console.log(JSON.stringify(baseline, null, 2));

    console.log("PASS: Test purchase baseline recorded");
    console.log("Product:", product.name);
    console.log("Product price:", subtotal / 100);
    console.log("Shipping:", shippingCharge / 100);
    console.log("Total payable:", baseline.total / 100);

    return;
  }

  const baseline = JSON.parse(
    fs.readFileSync(baselineFile, "utf8")
  );

  const orders = await Order.find({
    createdAt: {
      $gte: new Date(baseline.startedAt)
    }
  }).lean();

  assert.equal(
    orders.length,
    2,
    "Expected one guest and one registered order"
  );

  assert.equal(
    orders.filter(order => !order.customerId).length,
    1,
    "Expected exactly one guest order"
  );

  assert.equal(
    orders.filter(order => order.customerId).length,
    1,
    "Expected exactly one registered order"
  );

  const client = getRazorpayClient();

  for (const order of orders) {
    assert.equal(order.status, "confirmed");
    assert.equal(order.paymentStatus, "paid");
    assert.equal(order.currency, "INR");
    assert.equal(order.subtotal, baseline.subtotal);
    assert.equal(order.shippingCharge, baseline.shippingCharge);
    assert.equal(order.totalPayable, baseline.total);

    assert.equal(order.items.length, 1);

    assert.equal(
      String(order.items[0].productId),
      baseline.productId
    );

    assert.equal(order.items[0].quantity, 1);

    const payment = await Payment.findById(
      order.paymentAttemptId
    ).lean();

    assert.ok(payment);
    assert.equal(payment.status, "confirmed");
    assert.equal(payment.mode, "test");
    assert.equal(payment.amount, baseline.total);

    assert.equal(
      payment.razorpayPaymentId,
      order.razorpayPaymentId
    );

    const providerPayment =
      await client.payments.fetch(
        order.razorpayPaymentId
      );

    assert.equal(providerPayment.status, "captured");
    assert.equal(providerPayment.captured, true);
    assert.equal(providerPayment.amount, baseline.total);
    assert.equal(providerPayment.currency, "INR");
    assert.equal(providerPayment.amount_refunded, 0);

    assert.equal(
      providerPayment.order_id,
      order.razorpayOrderId
    );

    const hold = await Hold.findById(
      order.checkoutReservationId
    ).lean();

    assert.ok(hold);
    assert.equal(hold.status, "consumed");
    assert.equal(hold.reservationKeys.length, 1);

    const reservations = await Reservation.find({
      reservationKey: {
        $in: hold.reservationKeys
      }
    }).lean();

    assert.equal(
      reservations.length,
      hold.reservationKeys.length
    );

    for (const reservation of reservations) {
      assert.equal(reservation.status, "consumed");

      const movement = await Movement.findOne({
        operationId:
          "reservation:" +
          reservation._id +
          ":finalize"
      }).lean();

      assert.ok(movement);
      assert.equal(movement.type, "sale");

      assert.equal(
        movement.stockBefore - movement.stockAfter,
        1
      );

      assert.equal(
        movement.reservedBefore - movement.reservedAfter,
        1
      );
    }

    console.log(
      "PASS: Verified order",
      order.orderNumber
    );

    console.log(
      "Customer type:",
      order.customerId ? "Registered" : "Guest"
    );

    console.log("PASS: Razorpay captured payment");
    console.log("PASS: Inventory consumption");
    console.log("PASS: Correct shipping and total");
  }

  assert.equal(
    product.stockQuantity,
    baseline.stock - 2
  );

  assert.equal(
    product.reservedQuantity,
    baseline.reserved
  );

  assert.equal(
    shipping.revision,
    baseline.shippingRevision
  );

  assert.equal(
    await Order.countDocuments(),
    baseline.orders + 2
  );

  assert.equal(
    await Payment.countDocuments(),
    baseline.payments + 2
  );

  console.log("PASS: Exactly two orders created");
  console.log("PASS: Exactly two payment attempts");
  console.log("PASS: Physical stock deducted twice only");
  console.log("PASS: No remaining reserved inventory");
  console.log("PASS: Shipping configuration unchanged");

  console.log(JSON.stringify({
    stockBefore: baseline.stock,
    stockAfter: product.stockQuantity,
    reservedQuantity: product.reservedQuantity,
    confirmedOrders: orders.length
  }, null, 2));
}

main().catch(error => {
  console.error(
    "VALIDATION FAILED:",
    error.message
  );

  process.exitCode = 1;
}).finally(db.disconnectDatabase);
