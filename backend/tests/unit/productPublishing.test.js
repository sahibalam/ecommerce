const test = require("node:test");
const assert = require("node:assert/strict");
const mongoose = require("mongoose");

const {
  validatePublishableProduct,
  fingerprint
} = require("../../src/services/productPublishingService");

function fixture() {
  const id = new mongoose.Types.ObjectId();
  const imageId = new mongoose.Types.ObjectId();

  return {
    _id: id,
    __v: 0,
    updatedAt: new Date(),
    status: "draft",
    description: "Hydrating face serum",
    netQuantity: "30 ml",
    sellingPrice: 49900,
    mrp: 59900,
    gstRate: 18,
    stockQuantity: 10,
    categoryId: new mongoose.Types.ObjectId(),
    collectionIds: [],
    images: [{
      _id: imageId,
      key: `products/${id}/${imageId}.webp`,
      isPrimary: true,
      displayOrder: 0,
      altText: "Face serum"
    }]
  };
}

function reject(input, code) {
  assert.throws(
    () => validatePublishableProduct(input),
    error => error.code === code
  );
}

test("Accept valid draft", () => {
  assert.doesNotThrow(
    () => validatePublishableProduct(fixture())
  );
});

test("Reject missing product", () => {
  reject(null, "PRODUCT_NOT_FOUND");
});

for (const status of ["published", "archived"]) {
  test(`Reject ${status} product`, () => {
    reject(
      { ...fixture(), status },
      "INVALID_PRODUCT_TRANSITION"
    );
  });
}

test("Reject missing description", () => {
  reject(
    { ...fixture(), description: " " },
    "PRODUCT_DESCRIPTION_REQUIRED"
  );
});

test("Reject missing quantity", () => {
  reject(
    { ...fixture(), netQuantity: "" },
    "PRODUCT_NET_QUANTITY_REQUIRED"
  );
});

for (const sellingPrice of [0, -1, 60000, 499.5]) {
  test(`Reject invalid selling price ${sellingPrice}`, () => {
    reject(
      { ...fixture(), sellingPrice },
      "PRODUCT_PRICE_INVALID"
    );
  });
}

test("Reject unconfigured GST", () => {
  reject(
    { ...fixture(), gstRate: null },
    "PRODUCT_GST_REQUIRED"
  );
});

test("Accept explicitly configured zero GST", () => {
  assert.doesNotThrow(
    () => validatePublishableProduct({
      ...fixture(),
      gstRate: 0
    })
  );
});

test("Accept zero stock", () => {
  assert.doesNotThrow(
    () => validatePublishableProduct({
      ...fixture(),
      stockQuantity: 0
    })
  );
});

test("Reject product without images", () => {
  reject(
    { ...fixture(), images: [] },
    "PRODUCT_IMAGES_REQUIRED"
  );
});

test("Reject missing primary image", () => {
  const product = fixture();

  product.images[0].isPrimary = false;

  reject(product, "PRODUCT_PRIMARY_IMAGE_REQUIRED");
});

test("Reject multiple primary images", () => {
  const product = fixture();

  product.images.push({
    ...product.images[0]
  });

  reject(product, "PRODUCT_PRIMARY_IMAGE_REQUIRED");
});

test("Reject cross-product image reference", () => {
  const product = fixture();

  product.images[0].key =
    `products/${new mongoose.Types.ObjectId()}/${product.images[0]._id}.webp`;

  reject(product, "INVALID_IMAGE_STORAGE_REFERENCE");
});

test("Reject duplicate image keys", () => {
  const product = fixture();

  product.images.push({
    ...product.images[0],
    isPrimary: false
  });

  reject(product, "INVALID_IMAGE_STORAGE_REFERENCE");
});

test("Reject arbitrary image path", () => {
  const product = fixture();

  product.images[0].key =
    "branding/example.webp";

  reject(product, "INVALID_IMAGE_STORAGE_REFERENCE");
});

test("Reject more than ten images", () => {
  const product = fixture();

  product.images = Array.from(
    { length: 11 },
    (_, index) => {
      const id = new mongoose.Types.ObjectId();

      return {
        _id: id,
        key: `products/${product._id}/${id}.webp`,
        isPrimary: index === 0
      };
    }
  );

  reject(product, "PRODUCT_PRIMARY_IMAGE_REQUIRED");
});

test("Fingerprint stable for unchanged product", () => {
  const product = fixture();

  assert.equal(
    fingerprint(product),
    fingerprint(product)
  );
});

test("Fingerprint detects product version change", () => {
  const product = fixture();

  const before = fingerprint(product);

  product.__v += 1;

  assert.notEqual(before, fingerprint(product));
});

test("Fingerprint detects image metadata change", () => {
  const product = fixture();

  const before = fingerprint(product);

  product.images[0].altText = "Updated";

  assert.notEqual(before, fingerprint(product));
});

test("Fingerprint detects category change", () => {
  const product = fixture();

  const before = fingerprint(product);

  product.categoryId =
    new mongoose.Types.ObjectId();

  assert.notEqual(before, fingerprint(product));
});

test("Fingerprint detects collection change", () => {
  const product = fixture();

  const before = fingerprint(product);

  product.collectionIds.push(
    new mongoose.Types.ObjectId()
  );

  assert.notEqual(before, fingerprint(product));
});
