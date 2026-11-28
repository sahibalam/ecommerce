const test = require("node:test");
const assert = require("node:assert/strict");

const router = require(
  "../../src/routes/adminProduct.routes"
);

const controller = require(
  "../../src/controllers/adminInventoryController"
);

const versionMiddleware = require(
  "../../src/middlewares/requireProductVersion"
);

const {
  movementQuery
} = require("../../src/validators/inventoryQueryValidation");

test("Movement query defaults", () => {
  const result = movementQuery.parse({});

  assert.equal(result.page, 1);
  assert.equal(result.limit, 20);
});

test("Valid movement pagination", () => {
  const result = movementQuery.parse({
    page: "2",
    limit: "50"
  });

  assert.equal(result.page, 2);
  assert.equal(result.limit, 50);
});

for (const input of [
  { page: "0" },
  { page: "10001" },
  { page: "1.5" },
  { limit: "101" },
  { limit: "-1" },
  { limit: "abc" },
  { page: ["1", "2"] },
  { variantId: "invalid" },
  { variantId: { $ne: null } },
  { unknown: "true" }
]) {
  test("Reject query: " + JSON.stringify(input), () => {
    assert.equal(
      movementQuery.safeParse(input).success,
      false
    );
  });
}

const routes = [
  ["get", "/:id/inventory", "summary", false],
  ["post", "/:id/inventory/adjust", "adjust", true],
  ["get", "/:id/inventory/movements", "movements", false]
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
