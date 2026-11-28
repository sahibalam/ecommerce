const test = require("node:test");
const assert = require("node:assert/strict");

const router = require(
  "../../src/routes/adminProduct.routes"
);

const versionMiddleware = require(
  "../../src/middlewares/requireProductVersion"
);

const controller = require(
  "../../src/controllers/adminVariantController"
);

const routes = [
  ["get", "/:id/variants", "list", false],
  ["post", "/:id/convert-to-variable", "convert", true],
  ["post", "/:id/variants", "create", true],
  ["patch", "/:id/variants/:variantId", "update", true],
  ["delete", "/:id/variants/:variantId", "remove", true]
];

for (const [method, path, action, versioned] of routes) {
  test(method.toUpperCase() + " " + path, () => {
    const layer = router.stack.find(item =>
      item.route?.path === path &&
      item.route.methods[method]
    );

    assert.ok(layer);

    const handlers = layer.route.stack.map(
      item => item.handle
    );

    assert.equal(
      handlers.includes(versionMiddleware),
      versioned
    );

    assert.equal(
      handlers.at(-1),
      controller[action]
    );

    if (versioned) {
      assert.equal(handlers[0], versionMiddleware);
    }
  });
}
