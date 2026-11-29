const test = require("node:test");
const assert = require("node:assert/strict");
const mongoose = require("mongoose");

const Payment = require("../../src/models/PaymentAttempt");
const Hold = require("../../src/models/CheckoutReservation");
const Order = require("../../src/models/Order");
const Reservation = require("../../src/models/InventoryReservation");

const catalog = require("../../src/services/catalogTransaction");
const razorpay = require("../../src/services/razorpayClient");

const {
  createOrderImageSnapshot
} = require("../../src/services/orderImageSnapshot");

test("Captured payment preserves checkout image snapshot in order", async t => {
  const session = {};

  const productId = "507f1f77bcf86cd799439011";
  const imageId = "507f1f77bcf86cd799439012";

  const imageSnapshot = createOrderImageSnapshot({
    _id: productId,
    status: "published",
    images: [{
      _id: imageId,
      key: "products/" + productId + "/" + imageId + ".webp",
      altText: "Vitamin C Face Serum",
      isPrimary: true
    }]
  });

  assert.ok(imageSnapshot);

  const payment = {
    _id: new mongoose.Types.ObjectId(),
    checkoutReservationId: new mongoose.Types.ObjectId(),
    customerId: null,
    razorpayOrderId: "order_mock_image",
    razorpayPaymentId: null,
    amount: 49900,
    currency: "INR",
    status: "created",

    async save(options) {
      assert.equal(options.session, session);
    }
  };

  const hold = {
    _id: payment.checkoutReservationId,
    status: "reserved",
    expiresAt: new Date(Date.now() + 600000),
    reservationKeys: [],
    snapshot: {
      email: "test@example.com",
      deliveryAddress: {},
      items: [{
        productId,
        variantId: null,
        quantity: 1,
        unitPrice: 49900,
        lineTotal: 49900,
        imageSnapshot
      }],
      subtotal: 49900,
      shippingCharge: 0,
      totalPayable: 49900,
      currency: "INR"
    },

    async save(options) {
      assert.equal(options.session, session);
    }
  };

  t.mock.method(
    catalog,
    "withCatalogTransaction",
    async operation => operation(session)
  );

  t.mock.method(
    razorpay,
    "getRazorpayClient",
    () => ({
      payments: {
        async fetch(id) {
          assert.equal(id, "pay_mock_image");

          return {
            id,
            order_id: payment.razorpayOrderId,
            amount: 49900,
            currency: "INR",
            status: "captured",
            captured: true,
            amount_refunded: 0
          };
        }
      }
    })
  );

  t.mock.method(Payment, "findById", () => ({
    async session(value) {
      assert.equal(value, session);
      return payment;
    }
  }));

  t.mock.method(Hold, "findById", () => ({
    async session(value) {
      assert.equal(value, session);
      return hold;
    }
  }));

  t.mock.method(Reservation, "find", () => ({
    async session(value) {
      assert.equal(value, session);
      return [];
    }
  }));

  let savedOrder = null;

  t.mock.method(
    Order.prototype,
    "save",
    async function(options) {
      assert.equal(options.session, session);
      await this.validate();
      savedOrder = this.toObject();
      return this;
    }
  );

  // Load after mocking destructured dependencies.
  const servicePath = require.resolve(
    "../../src/services/paymentVerificationService"
  );

  delete require.cache[servicePath];

  t.after(() => {
    delete require.cache[servicePath];
  });

  const {
    confirmCapturedPayment
  } = require(servicePath);

  const result = await confirmCapturedPayment(
    payment,
    "pay_mock_image",
    true
  );

  assert.ok(savedOrder);

  assert.deepEqual(
    savedOrder.items[0].imageSnapshot,
    imageSnapshot
  );

  assert.equal(savedOrder.items[0].image, undefined);
  assert.equal(savedOrder.totalPayable, 49900);
  assert.equal(savedOrder.paymentStatus, "paid");
  assert.equal(savedOrder.status, "confirmed");

  assert.equal(hold.status, "consumed");
  assert.equal(payment.status, "confirmed");
  assert.equal(result.totalPayable, 49900);
  assert.equal(result.status, "confirmed");
});
