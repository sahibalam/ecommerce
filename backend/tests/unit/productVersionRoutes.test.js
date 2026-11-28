const test = require("node:test");
const assert = require("node:assert/strict");
const express = require("express");
const request = require("supertest");

const middleware =
  require("../../src/middlewares/requireProductVersion");

const router =
  require("../../src/routes/adminProduct.routes");

const mutations = [
  ["patch", "/:id"],
  ["delete", "/:id"],
  ["post", "/:id/publish"],
  ["post", "/:id/unpublish"],
  ["post", "/:id/archive"],
  ["post", "/:id/images/upload-request"],
  ["post", "/:id/images/confirm"],
  ["patch", "/:id/images/reorder"],
  ["patch", "/:id/images/:imageId"],
  ["delete", "/:id/images/:imageId"]
];

function findRoute(method, path) {
  const layer = router.stack.find(
    layer =>
      layer.route?.path === path &&
      layer.route.methods[method]
  );

  assert.ok(layer, `Missing route ${method} ${path}`);

  return layer.route;
}

for (const [method, path] of mutations) {
  test(`${method.toUpperCase()} ${path}: mandatory middleware`, () => {
    const route = findRoute(method, path);

    assert.equal(
      route.stack[0].handle,
      middleware
    );
  });

  for (const [label, version, status, code] of [
    [
      "missing version",
      undefined,
      428,
      "PRODUCT_VERSION_REQUIRED"
    ],
    [
      "invalid version",
      "-1",
      400,
      "INVALID_PRODUCT_VERSION"
    ],
    [
      "valid version zero",
      "0",
      200,
      null
    ]
  ]) {
    test(`${method.toUpperCase()} ${path}: ${label}`, async () => {
      const route = findRoute(method, path);

      const app = express();

      app[method](
        path,
        route.stack[0].handle,
        (req, res) => res.json({
          version: req.expectedProductVersion
        })
      );

      const url = path
        .replace(":id", "507f1f77bcf86cd799439011")
        .replace(":imageId", "507f1f77bcf86cd799439012");

      let operation = request(app)[method](url);

      if (version !== undefined) {
        operation = operation.set(
          "X-Product-Version",
          version
        );
      }

      const response = await operation;

      assert.equal(response.status, status);

      if (code) {
        assert.equal(response.body.code, code);
      } else {
        assert.equal(response.body.version, 0);
      }
    });
  }
}

for (const [method, path] of [
  ["get", "/"],
  ["get", "/:id"],
  ["get", "/:id/images"],
  ["post", "/"]
]) {
  test(`${method.toUpperCase()} ${path}: version independent`, () => {
    const route = findRoute(method, path);

    assert.ok(
      !route.stack.some(
        layer => layer.handle === middleware
      )
    );
  });
}
