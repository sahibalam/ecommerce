const test = require("node:test");
const assert = require("node:assert/strict");

const {
  validatePublishableVariants
} = require("../../src/services/variantPublishingValidation");

const product = {
  productType: "variable",
  images: [{ _id: "image-1" }]
};

const variant = {
  isActive: true,
  mrp: 100000,
  sellingPrice: 80000,
  stockQuantity: 10,
  reservedQuantity: 2,
  imageId: "image-1"
};

test("Simple product requires no variants", () => {
  assert.doesNotThrow(() =>
    validatePublishableVariants({
      productType: "simple"
    }, [])
  );
});

test("Valid active variant", () => {
  assert.doesNotThrow(() =>
    validatePublishableVariants(product, [variant])
  );
});

test("Reject empty variants", () => {
  assert.throws(() =>
    validatePublishableVariants(product, []),
    { code: "ACTIVE_VARIANT_REQUIRED" }
  );
});

test("Reject inactive-only variants", () => {
  assert.throws(() =>
    validatePublishableVariants(product, [{
      ...variant,
      isActive: false
    }]),
    { code: "ACTIVE_VARIANT_REQUIRED" }
  );
});

for (const sellingPrice of [
  0, -1, 100001, 1.5
]) {
  test("Reject variant price: " + sellingPrice, () => {
    assert.throws(() =>
      validatePublishableVariants(product, [{
        ...variant,
        sellingPrice
      }]),
      { code: "VARIANT_PRICE_INVALID" }
    );
  });
}

test("Zero stock variant can be published", () => {
  assert.doesNotThrow(() =>
    validatePublishableVariants(product, [{
      ...variant,
      stockQuantity: 0,
      reservedQuantity: 0
    }])
  );
});

test("Variant image is optional", () => {
  assert.doesNotThrow(() =>
    validatePublishableVariants(product, [{
      ...variant,
      imageId: null
    }])
  );
});

test("Reject cross-product image", () => {
  assert.throws(() =>
    validatePublishableVariants(product, [{
      ...variant,
      imageId: "another-image"
    }]),
    { code: "INVALID_VARIANT_IMAGE" }
  );
});

test("Protect inactive variant image references", () => {
  assert.throws(() =>
    validatePublishableVariants(product, [
      variant,
      {
        ...variant,
        isActive: false,
        imageId: "another-image"
      }
    ]),
    { code: "INVALID_VARIANT_IMAGE" }
  );
});

for (const changes of [
  { stockQuantity: -1 },
  { reservedQuantity: -1 },
  { reservedQuantity: 11 },
  { stockQuantity: 10.5 },
  { reservedQuantity: 1.5 }
]) {
  test("Reject inventory: " +
    JSON.stringify(changes), () => {
    assert.throws(() =>
      validatePublishableVariants(product, [{
        ...variant,
        ...changes
      }]),
      { code: "VARIANT_INVENTORY_INVALID" }
    );
  });
}
