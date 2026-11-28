const test = require("node:test");
const assert = require("node:assert/strict");
const express = require("express");
const request = require("supertest");

const CatalogError =
  require("../../src/utils/catalogError");

const {
  assertProductVersion
} = require("../../src/utils/productVersion");

const productService =
  require("../../src/services/productService");

const uploadService =
  require("../../src/services/productImageService");

const imageService =
  require("../../src/services/productImageManagementService");

const product =
  require("../../src/controllers/adminProductController");

const upload =
  require("../../src/controllers/adminProductImageController");

const images =
  require("../../src/controllers/adminImageManagementController");

const productId = "507f1f77bcf86cd799439011";
const imageId = "507f1f77bcf86cd799439012";
const adminId = "507f1f77bcf86cd799439013";
const uploadId = "507f1f77bcf86cd799439014";

const app = express();

app.use(express.json());

// Synthetic authenticated admin for isolated
// controller testing. Never used by production app.
app.use((req, res, next) => {
  req.admin = {
    id: adminId,
    role: "owner"
  };

  next();
});

app.patch("/:id", product.update);
app.delete("/:id", product.remove);
app.post("/:id/publish", product.publish);
app.post("/:id/unpublish", product.unpublish);
app.post("/:id/archive", product.archive);

app.post(
  "/:id/images/upload-request",
  upload.requestUpload
);

app.post(
  "/:id/images/confirm",
  upload.confirmUpload
);

app.patch(
  "/:id/images/reorder",
  images.reorderImages
);

app.patch(
  "/:id/images/:imageId",
  images.updateImage
);

app.delete(
  "/:id/images/:imageId",
  images.removeImage
);

app.get("/:id", product.get);
app.get("/:id/images", upload.listImages);
app.post("/", product.create);

const base = `/${productId}`;

const operations = [
  {
    name: "Update product",
    method: "patch",
    path: base,
    service: productService,
    action: "update",
    body: { sellingPrice: 44900 },
    status: 200,
    args: [productId, { sellingPrice: 44900 }]
  },
  {
    name: "Delete product",
    method: "delete",
    path: base,
    service: productService,
    action: "remove",
    body: {},
    status: 200,
    args: [productId]
  },

  ...["publish", "unpublish", "archive"].map(action => ({
    name: action,
    method: "post",
    path: `${base}/${action}`,
    service: productService,
    action: "changeStatus",
    body: {},
    status: 200,
    args: [productId, action]
  })),

  {
    name: "Request upload",
    method: "post",
    path: `${base}/images/upload-request`,
    service: uploadService,
    action: "requestUpload",
    body: {
      contentType: "image/png",
      size: 1024
    },
    status: 201,
    args: [
      productId,
      adminId,
      {
        contentType: "image/png",
        size: 1024
      }
    ]
  },
  {
    name: "Confirm upload",
    method: "post",
    path: `${base}/images/confirm`,
    service: uploadService,
    action: "confirmUpload",
    body: {
      uploadId,
      altText: "Test image"
    },
    status: 200,
    args: [
      productId,
      adminId,
      {
        uploadId,
        altText: "Test image"
      }
    ]
  },
  {
    name: "Update image metadata",
    method: "patch",
    path: `${base}/images/${imageId}`,
    service: imageService,
    action: "updateImage",
    body: {
      altText: "Updated image",
      isPrimary: true
    },
    status: 200,
    args: [
      productId,
      imageId,
      {
        altText: "Updated image",
        isPrimary: true
      }
    ]
  },
  {
    name: "Reorder images",
    method: "patch",
    path: `${base}/images/reorder`,
    service: imageService,
    action: "reorderImages",
    body: {
      imageIds: [imageId]
    },
    status: 200,
    args: [productId, [imageId]]
  },
  {
    name: "Delete image",
    method: "delete",
    path: `${base}/images/${imageId}`,
    service: imageService,
    action: "removeImage",
    body: {},
    status: 200,
    args: [productId, imageId]
  }
];

function send(operation, version) {
  let req = request(app)[operation.method](
    operation.path
  ).send(operation.body);

  if (version !== undefined) {
    req = req.set(
      "X-Product-Version",
      version
    );
  }

  return req;
}

for (const operation of operations) {
  test(
    `${operation.name}: valid version forwarded`,
    async t => {
      const mock = t.mock.method(
        operation.service,
        operation.action,
        async () => ({
          _id: productId,
          __v: 8,
          productVersion: 8
        })
      );

      const response = await send(
        operation,
        "7"
      );

      assert.equal(
        response.status,
        operation.status,
        JSON.stringify(response.body)
      );

      assert.equal(response.body.success, true);

      assert.equal(
        mock.mock.callCount(),
        1
      );

      assert.deepEqual(
        mock.mock.calls[0].arguments,
        [
            ...operation.args,
            7,
            ...(operation.name === "Update product"
              ? [adminId]
              : [])
          ]
      );

      assert.equal(
        response.headers["cache-control"],
        "no-store"
      );
    }
  );

  test(
    `${operation.name}: invalid version rejected before service`,
    async t => {
      const mock = t.mock.method(
        operation.service,
        operation.action,
        async () => ({})
      );

      const response = await send(
        operation,
        "-1"
      );

      assert.equal(response.status, 400);

      assert.equal(
        response.body.code,
        "INVALID_PRODUCT_VERSION"
      );

      assert.equal(
        mock.mock.callCount(),
        0
      );
    }
  );

  test(
    `${operation.name}: temporary legacy compatibility`,
    async t => {
      const mock = t.mock.method(
        operation.service,
        operation.action,
        async () => ({})
      );

      const response = await send(
        operation,
        undefined
      );

      assert.equal(
        response.status,
        operation.status,
        JSON.stringify(response.body)
      );

      assert.equal(
        mock.mock.callCount(),
        1
      );

      assert.deepEqual(
        mock.mock.calls[0].arguments,
        [
            ...operation.args,
            undefined,
            ...(operation.name === "Update product"
              ? [adminId]
              : [])
          ]
      );
    }
  );

  test(
    `${operation.name}: safe conflict response`,
    async t => {
      t.mock.method(
        operation.service,
        operation.action,
        async (...args) => {
          assertProductVersion(
            { __v: 8 },
            args[operation.args.length]
          );
        }
      );

      const response = await send(
        operation,
        "7"
      );

      assert.equal(response.status, 409);

      assert.equal(
        response.body.code,
        "PRODUCT_UPDATE_CONFLICT"
      );

      assert.equal(
        response.body.expectedVersion,
        7
      );

      assert.equal(
        response.body.currentVersion,
        8
      );

      assert.equal(
        response.body.success,
        false
      );

      assert.equal(
        response.headers["cache-control"],
        "no-store"
      );
    }
  );
}

test("Version zero is forwarded correctly", async t => {
  const mock = t.mock.method(
    productService,
    "update",
    async () => ({ __v: 1 })
  );

  const response = await send(
    operations[0],
    "0"
  );

  assert.equal(response.status, 200);

  assert.equal(
    mock.mock.calls[0].arguments[2],
    0
  );

  assert.equal(
    mock.mock.calls[0].arguments[3],
    adminId
  );
});

test("Unrelated errors expose no version metadata", async t => {
  t.mock.method(
    productService,
    "update",
    async () => {
      const error = new CatalogError(
        409,
        "PRODUCT_ARCHIVED",
        "Product archived"
      );

      error.expectedVersion = 7;
      error.currentVersion = 8;

      throw error;
    }
  );

  const response = await send(
    operations[0],
    "7"
  );

  assert.equal(response.status, 409);

  assert.equal(
    response.body.code,
    "PRODUCT_ARCHIVED"
  );

  assert.equal(
    "expectedVersion" in response.body,
    false
  );

  assert.equal(
    "currentVersion" in response.body,
    false
  );
});

test("Product detail read needs no version", async t => {
  t.mock.method(
    productService,
    "getById",
    async () => ({
      _id: productId,
      __v: 7
    })
  );

  const response = await request(app)
    .get(base);

  assert.equal(response.status, 200);

  assert.equal(
    response.body.data.item.__v,
    7
  );
});

test("Image list read needs no version", async t => {
  t.mock.method(
    uploadService,
    "listImages",
    async () => ({
      images: [],
      productVersion: 7
    })
  );

  const response = await request(app)
    .get(`${base}/images`);

  assert.equal(response.status, 200);

  assert.equal(
    response.body.data.productVersion,
    7
  );
});

test("Product creation needs no version", async t => {
  t.mock.method(
    productService,
    "create",
    async () => ({
      _id: productId,
      __v: 0
    })
  );

  const response = await request(app)
    .post("/")
    .send({
      name: "Test Serum",
      sku: "TEST-SERUM",
      categoryId: imageId,
      mrp: 50000,
      sellingPrice: 44900
    });

  assert.equal(
    response.status,
    201,
    JSON.stringify(response.body)
  );

  assert.equal(
    response.body.data.item.__v,
    0
  );
});
