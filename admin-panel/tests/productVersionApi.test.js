import test from "node:test";
import assert from "node:assert/strict";

import {
  createProductApi
} from "../src/services/productApi.js";

const id = "507f1f77bcf86cd799439011";
const imageId = "507f1f77bcf86cd799439012";

const base = `/admin/products/${id}`;

function fixture() {
  const calls = [];

  const client = {};

  for (const method of [
    "get", "post", "patch", "delete"
  ]) {
    client[method] = async (...args) => {
      calls.push({ method, args });

      return {
        data: {
          success: true,
          data: {
            item: {
              _id: id,
              __v: 8
            },
            productVersion: 8
          }
        }
      };
    };
  }

  return {
    api: createProductApi(client),
    calls
  };
}

const operations = [
  {
    name: "updateProduct",
    method: "patch",
    path: base,
    args: [id, { sellingPrice: 44900 }],
    body: { sellingPrice: 44900 }
  },
  {
    name: "deleteProduct",
    method: "delete",
    path: base,
    args: [id]
  },

  ...["publish", "unpublish", "archive"].map(action => ({
    name: `${action}Product`,
    method: "post",
    path: `${base}/${action}`,
    args: [id],
    body: {}
  })),

  {
    name: "requestImageUpload",
    method: "post",
    path: `${base}/images/upload-request`,
    args: [
      id,
      { contentType: "image/png", size: 1024 }
    ],
    body: {
      contentType: "image/png",
      size: 1024
    }
  },
  {
    name: "confirmImageUpload",
    method: "post",
    path: `${base}/images/confirm`,
    args: [id, { uploadId: imageId }],
    body: { uploadId: imageId }
  },
  {
    name: "updateProductImage",
    method: "patch",
    path: `${base}/images/${imageId}`,
    args: [id, imageId, { altText: "Serum" }],
    body: { altText: "Serum" }
  },
  {
    name: "reorderProductImages",
    method: "patch",
    path: `${base}/images/reorder`,
    args: [id, [imageId]],
    body: { imageIds: [imageId] }
  },
  {
    name: "deleteProductImage",
    method: "delete",
    path: `${base}/images/${imageId}`,
    args: [id, imageId]
  }
];

for (const operation of operations) {
  test(`${operation.name}: forwards version header`, async () => {
    const { api, calls } = fixture();

    await api[operation.name](
      ...operation.args,
      7
    );

    const config = {
      headers: {
        "X-Product-Version": "7"
      }
    };

    const expectedArgs =
      operation.method === "delete"
        ? [
            operation.path,
            { data: {}, ...config }
          ]
        : [
            operation.path,
            operation.body,
            config
          ];

    assert.deepEqual(calls, [{
      method: operation.method,
      args: expectedArgs
    }]);
  });

  test(`${operation.name}: rejects invalid version before HTTP`, async () => {
    const { api, calls } = fixture();

    await assert.rejects(
      async () => api[operation.name](
        ...operation.args,
        -1
      )
    );

    assert.equal(calls.length, 0);
  });

  test(`${operation.name}: preserves temporary compatibility`, async () => {
    const { api, calls } = fixture();

    await api[operation.name](
      ...operation.args
    );

    const expectedArgs =
      operation.method === "delete"
        ? [operation.path, { data: {} }]
        : [operation.path, operation.body];

    assert.deepEqual(calls, [{
      method: operation.method,
      args: expectedArgs
    }]);
  });
}

test("Version zero is sent correctly", async () => {
  const { api, calls } = fixture();

  await api.updateProduct(
    id,
    { stockQuantity: 10 },
    0
  );

  assert.equal(
    calls[0].args[2].headers["X-Product-Version"],
    "0"
  );
});

test("Product creation remains version independent", async () => {
  const { api, calls } = fixture();

  const payload = { name: "Test Serum" };

  await api.createProduct(payload);

  assert.deepEqual(calls, [{
    method: "post",
    args: ["/admin/products", payload]
  }]);
});

test("Product detail read remains unchanged", async () => {
  const { api, calls } = fixture();

  const signal = new AbortController().signal;

  await api.getProduct(id, signal);

  assert.deepEqual(calls, [{
    method: "get",
    args: [base, { signal }]
  }]);
});

test("Image list read remains unchanged", async () => {
  const { api, calls } = fixture();

  const signal = new AbortController().signal;

  await api.listProductImages(id, signal);

  assert.deepEqual(calls, [{
    method: "get",
    args: [`${base}/images`, { signal }]
  }]);
});

test("Product listing remains unchanged", async () => {
  const { api, calls } = fixture();

  const params = { page: 1, limit: 20 };
  const signal = new AbortController().signal;

  await api.listProducts(params, signal);

  assert.deepEqual(calls, [{
    method: "get",
    args: [
      "/admin/products",
      { params, signal }
    ]
  }]);
});

test("Version conflict is not automatically retried", async () => {
  let attempts = 0;

  const error = {
    response: {
      status: 409,
      data: {
        code: "PRODUCT_UPDATE_CONFLICT",
        currentVersion: 8
      }
    }
  };

  const api = createProductApi({
    async patch() {
      attempts += 1;
      throw error;
    }
  });

  await assert.rejects(
    () => api.updateProduct(
      id,
      { stockQuantity: 10 },
      7
    ),
    actual => actual === error
  );

  assert.equal(attempts, 1);
});
