import test from "node:test";
import assert from "node:assert/strict";

import {
  createVariantInventoryApi
} from "../src/services/variantInventoryApi.js";

const id = "a".repeat(24);
const variantId = "b".repeat(24);

function setup() {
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
          data: { productVersion: 8 }
        }
      };
    };
  }

  return {
    api: createVariantInventoryApi(client),
    calls
  };
}

const mutations = [
  ["convertToVariable", [id], "post", "/convert-to-variable"],
  ["createVariant", [id, {}], "post", "/variants"],
  ["updateVariant", [id, variantId, {}], "patch", `/variants/${variantId}`],
  ["deleteVariant", [id, variantId], "delete", `/variants/${variantId}`],
  ["adjustInventory", [id, {}], "post", "/inventory/adjust"]
];

for (const [name, args, method, suffix] of mutations) {
  test(`${name} sends required product version`, async () => {
    const { api, calls } = setup();

    await api[name](...args, 7);

    const call = calls[0];

    assert.equal(call.method, method);

    assert.equal(
      call.args[0],
      `/admin/products/${id}${suffix}`
    );

    assert.equal(
      call.args.at(-1).headers["X-Product-Version"],
      "7"
    );

    if (method === "delete") {
      assert.deepEqual(call.args.at(-1).data, {});
    }
  });

  test(`${name} rejects missing version`, async () => {
    const { api, calls } = setup();

    await assert.rejects(api[name](...args));
    assert.equal(calls.length, 0);
  });
}

for (const [name, suffix] of [
  ["listVariants", "/variants"],
  ["getInventory", "/inventory"],
  ["listMovements", "/inventory/movements"]
]) {
  test(`${name} uses read-only endpoint`, async () => {
    const { api, calls } = setup();

    await api[name](id);

    assert.equal(calls[0].method, "get");
    assert.equal(
      calls[0].args[0],
      `/admin/products/${id}${suffix}`
    );
  });
}

test("Invalid product ID rejected", async () => {
  const { api, calls } = setup();

  await assert.rejects(api.getInventory("../bad"));
  assert.equal(calls.length, 0);
});

test("Invalid variant ID rejected", async () => {
  const { api, calls } = setup();

  await assert.rejects(
    api.deleteVariant(id, "../bad", 1)
  );

  assert.equal(calls.length, 0);
});

test("Invalid API response rejected", async () => {
  const api = createVariantInventoryApi({
    get: async () => ({ data: { success: false } })
  });

  await assert.rejects(api.getInventory(id));
});
