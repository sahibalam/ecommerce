import test from "node:test";
import assert from "node:assert/strict";

import {
  createProductApi
} from "../src/services/productApi.js";

const id = "507f1f77bcf86cd799439011";
const imageId = "507f1f77bcf86cd799439012";

const base = "/admin/products";
const product = `${base}/${id}`;
const images = `${product}/images`;

const item = { _id: id, name: "Face Serum" };
const payload = { name: "Face Serum" };

function setup(data = { item }) {
  const calls = [];

  const client = Object.fromEntries(
    ["get", "post", "patch", "delete"].map(
      method => [
        method,
        async (...args) => {
          calls.push([method, ...args]);

          return {
            data: {
              success: true,
              data
            }
          };
        }
      ]
    )
  );

  return {
    api: createProductApi(client),
    calls
  };
}

const cases = [
  [
    "List products",
    api => api.listProducts({ page: 2 }),
    ["get", base, {
      params: { page: 2 },
      signal: undefined
    }]
  ],
  [
    "Get product",
    api => api.getProduct(id),
    ["get", product, { signal: undefined }]
  ],
  [
    "Create product",
    api => api.createProduct(payload),
    ["post", base, payload]
  ],
  [
    "Update product",
    api => api.updateProduct(id, payload),
    ["patch", product, payload]
  ],
  [
    "Delete product with JSON body",
    api => api.deleteProduct(id),
    ["delete", product, { data: {} }]
  ],
  [
    "Publish product",
    api => api.publishProduct(id),
    ["post", `${product}/publish`, {}]
  ],
  [
    "Unpublish product",
    api => api.unpublishProduct(id),
    ["post", `${product}/unpublish`, {}]
  ],
  [
    "Archive product",
    api => api.archiveProduct(id),
    ["post", `${product}/archive`, {}]
  ],
  [
    "List product images",
    api => api.listProductImages(id),
    ["get", images, { signal: undefined }]
  ],
  [
    "Request image upload",
    api => api.requestImageUpload(id, {
      contentType: "image/png",
      size: 100
    }),
    ["post", `${images}/upload-request`, {
      contentType: "image/png",
      size: 100
    }]
  ],
  [
    "Confirm image upload",
    api => api.confirmImageUpload(id, {
      uploadId: imageId,
      altText: "Serum"
    }),
    ["post", `${images}/confirm`, {
      uploadId: imageId,
      altText: "Serum"
    }]
  ],
  [
    "Update product image",
    api => api.updateProductImage(
      id, imageId, { isPrimary: true }
    ),
    ["patch", `${images}/${imageId}`, {
      isPrimary: true
    }]
  ],
  [
    "Reorder product images",
    api => api.reorderProductImages(
      id, [imageId]
    ),
    ["patch", `${images}/reorder`, {
      imageIds: [imageId]
    }]
  ],
  [
    "Delete product image",
    api => api.deleteProductImage(id, imageId),
    ["delete", `${images}/${imageId}`, {
      data: {}
    }]
  ]
];

for (const [name, operation, expected] of cases) {
  test(name, async () => {
    const { api, calls } = setup();

    await operation(api);

    assert.deepEqual(calls, [expected]);
  });
}

test("Unwrap product item", async () => {
  const { api } = setup();

  assert.deepEqual(
    await api.getProduct(id),
    item
  );
});

test("Unwrap paginated list", async () => {
  const data = {
    items: [item],
    pagination: { page: 1, total: 1 }
  };

  const { api } = setup(data);

  assert.deepEqual(
    await api.listProducts(),
    data
  );
});

test("Forward cancellation signal", async () => {
  const { api, calls } = setup();

  const controller = new AbortController();

  await api.getProduct(id, controller.signal);

  assert.equal(
    calls[0][2].signal,
    controller.signal
  );
});

test("Reject invalid product ID", async () => {
  const { api, calls } = setup();

  await assert.rejects(
    api.getProduct("../auth/logout"),
    /Invalid product or image ID/
  );

  assert.equal(calls.length, 0);
});

test("Reject invalid image ID", async () => {
  const { api, calls } = setup();

  await assert.rejects(
    api.deleteProductImage(id, "invalid"),
    /Invalid product or image ID/
  );

  assert.equal(calls.length, 0);
});

test("Reject malformed API response", async () => {
  const api = createProductApi({
    get: async () => ({
      data: { success: false }
    })
  });

  await assert.rejects(
    api.getProduct(id),
    /Invalid product API response/
  );
});

test("Reject missing product item", async () => {
  const { api } = setup({});

  await assert.rejects(
    api.getProduct(id),
    /Product missing/
  );
});

test("Preserve backend error", async () => {
  const error = new Error("Conflict");

  error.response = {
    status: 409,
    data: { code: "PRODUCT_SKU_EXISTS" }
  };

  const api = createProductApi({
    post: async () => { throw error; }
  });

  await assert.rejects(
    api.createProduct(payload),
    received => received === error
  );
});
