import test from "node:test";
import assert from "node:assert/strict";

import {
  isProductId,
  productEditPath,
  canEditProduct,
  validateLoadedProduct,
  buildProductListQuery,
  getProductLoadError
} from "../src/utils/productRouting.js";

const id = "507f1f77bcf86cd799439011";
const otherId = "507f1f77bcf86cd799439012";

test("Accept valid product ID", () => {
  assert.equal(isProductId(id), true);
});

test("Accept uppercase product ID", () => {
  assert.equal(isProductId(id.toUpperCase()), true);
});

for (const value of [
  null, undefined, "", 123, "invalid", "../products"
]) {
  test(`Reject invalid ID: ${value}`, () => {
    assert.equal(isProductId(value), false);
  });
}

test("Build persistent product edit URL", () => {
  assert.equal(
    productEditPath(id),
    `/products/${id}/edit`
  );
});

test("Normalize uppercase edit URL", () => {
  assert.equal(
    productEditPath(id.toUpperCase()),
    `/products/${id}/edit`
  );
});

test("Reject invalid edit URL", () => {
  assert.throws(() => productEditPath("../admin"));
});

test("Draft is editable", () => {
  assert.equal(
    canEditProduct({ _id: id, status: "draft" }),
    true
  );
});

for (const status of ["published", "archived", "unknown"]) {
  test(`${status} is not editable`, () => {
    assert.equal(
      canEditProduct({ _id: id, status }),
      false
    );
  });
}

test("Missing product is not editable", () => {
  assert.equal(canEditProduct(null), false);
});

test("Validate matching product response", () => {
  const product = { _id: id, status: "draft" };

  assert.equal(
    validateLoadedProduct(product, id),
    product
  );
});

test("Reject mismatched product response", () => {
  assert.throws(() =>
    validateLoadedProduct(
      { _id: otherId, status: "draft" },
      id
    )
  );
});

test("Reject missing product response", () => {
  assert.throws(() => validateLoadedProduct(null, id));
});

test("Reject unknown product status", () => {
  assert.throws(() =>
    validateLoadedProduct(
      { _id: id, status: "unknown" },
      id
    )
  );
});

test("Default product listing query", () => {
  assert.deepEqual(buildProductListQuery(), {
    search: "",
    status: "all",
    page: 1,
    limit: 20,
    sortBy: "createdAt",
    sortOrder: "desc"
  });
});

test("Search and filter products", () => {
  const query = buildProductListQuery({
    search: "  Face Serum  ",
    status: "draft",
    page: 2
  });

  assert.equal(query.search, "Face Serum");
  assert.equal(query.status, "draft");
  assert.equal(query.page, 2);
});

test("Limit search length", () => {
  assert.equal(
    buildProductListQuery({
      search: "a".repeat(150)
    }).search.length,
    100
  );
});

test("Reject invalid status filter", () => {
  assert.throws(() =>
    buildProductListQuery({ status: "invalid" })
  );
});

for (const page of [0, -1, 1.5, 10001]) {
  test(`Reject invalid page: ${page}`, () => {
    assert.throws(() => buildProductListQuery({ page }));
  });
}

test("Handle missing product", () => {
  assert.equal(
    getProductLoadError({ response: { status: 404 } }),
    "This product no longer exists."
  );
});

test("Handle forbidden product", () => {
  assert.match(
    getProductLoadError({ response: { status: 403 } }),
    /permission/
  );
});

test("Handle network failure", () => {
  assert.match(getProductLoadError(new Error()), /retry/);
});
