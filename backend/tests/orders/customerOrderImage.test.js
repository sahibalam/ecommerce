const test = require("node:test");
const assert = require("node:assert/strict");

const {
  presentSummary,
  presentDetails
} = require("../../src/services/customerOrderService");

const productId = "aaaaaaaaaaaaaaaaaaaaaaaa";

const image = {
  url: "https://example.com/product.webp?signature=test",
  altText: "Vitamin C Face Serum"
};

const item = {
  productId,
  variantId: null,
  name: "Vitamin C Face Serum",
  brandName: "Lhamo's Botanicals",
  sku: "TEST-SERUM-001",
  quantity: 1,
  unitPrice: 49900,
  mrp: 59900,
  lineTotal: 49900,
  options: [],
  imageSnapshot: {
    key: `products/${productId}/bbbbbbbbbbbbbbbbbbbbbbbb.webp`,
    altText: "Private storage reference"
  }
};

function makeOrder(productItem) {
  return {
    _id: "cccccccccccccccccccccccc",
    orderNumber: "TEST-ORDER",
    status: "confirmed",
    paymentStatus: "paid",
    subtotal: 49900,
    shippingCharge: 7900,
    totalPayable: 57800,
    currency: "INR",
    confirmedAt: new Date(),
    createdAt: new Date(),
    items: [productItem],
    deliveryAddress: {},
    fulfillmentHistory: []
  };
}

test("order summary exposes resolved image", () => {
  const result = presentSummary(
    makeOrder({ ...item, image })
  );

  assert.deepEqual(result.items[0].image, image);
});

test("order details exposes resolved image", () => {
  const result = presentDetails(
    makeOrder({ ...item, image })
  );

  assert.deepEqual(result.items[0].image, image);
});

test("missing image returns null", () => {
  const result = presentSummary(makeOrder(item));

  assert.equal(result.items[0].image, null);
});

test("unsafe image URLs are rejected", () => {
  for (const url of [
    "javascript:alert(1)",
    "http://example.com/image.webp",
    "https://user:password@example.com/image.webp",
    "invalid-url"
  ]) {
    const result = presentSummary(
      makeOrder({
        ...item,
        image: { url }
      })
    );

    assert.equal(result.items[0].image, null);
  }
});

test("internal image snapshot is not exposed", () => {
  const result = presentSummary(
    makeOrder({ ...item, image })
  );

  assert.equal(
    Object.hasOwn(result.items[0], "imageSnapshot"),
    false
  );
});

test("extra image metadata is not exposed", () => {
  const result = presentSummary(
    makeOrder({
      ...item,
      image: {
        ...image,
        key: "internal-storage-key",
        bucket: "internal-bucket"
      }
    })
  );

  assert.deepEqual(result.items[0].image, image);
});

test("existing order pricing remains unchanged", () => {
  const result = presentDetails(
    makeOrder({ ...item, image })
  );

  assert.equal(result.subtotal, 49900);
  assert.equal(result.shippingCharge, 7900);
  assert.equal(result.totalPayable, 57800);
  assert.equal(result.items[0].unitPrice, 49900);
  assert.equal(result.items[0].quantity, 1);
});

test("order status and payment status remain unchanged", () => {
  const result = presentDetails(
    makeOrder({ ...item, image })
  );

  assert.equal(result.status, "confirmed");
  assert.equal(result.paymentStatus, "paid");
});
