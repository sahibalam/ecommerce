import test from "node:test";
import assert from "node:assert/strict";

import {
  createProductVersionController
} from "../src/utils/productVersionController.js";

import {
  createVersionedInventoryService
} from "../src/services/versionedInventoryService.js";

function setup(service) {
  const controller = createProductVersionController(7);

  return {
    controller,
    api: createVersionedInventoryService(
      service,
      controller
    )
  };
}

test("Successful variant mutation updates version", async () => {
  const { api, controller } = setup({
    createVariant: async (id, payload, version) => {
      assert.equal(version, 7);
      return { productVersion: 8 };
    }
  });

  await api.createVariant("product", {});
  assert.equal(controller.getState().version, 8);
});

test("Next mutation uses latest accepted version", async () => {
  const { api, controller } = setup({
    adjustInventory: async (id, payload, version) => ({
      productVersion: version + 1
    })
  });

  await api.adjustInventory("product", {});
  await api.adjustInventory("product", {});

  assert.equal(controller.getState().version, 9);
});

test("Unexpected version jump blocks mutations", async () => {
  const { api, controller } = setup({
    createVariant: async () => ({ productVersion: 10 })
  });

  await assert.rejects(api.createVariant("product", {}));
  assert.equal(controller.canMutate(), false);
});

test("Missing response version blocks mutations", async () => {
  const { api, controller } = setup({
    createVariant: async () => ({})
  });

  await assert.rejects(api.createVariant("product", {}));
  assert.equal(controller.canMutate(), false);
});

test("Network failure requires reload", async () => {
  const { api, controller } = setup({
    adjustInventory: async () => {
      throw new Error("Network failure");
    }
  });

  await assert.rejects(api.adjustInventory("product", {}));
  assert.equal(controller.getState().uncertain, true);
});

test("Ordinary validation error does not block controller", async () => {
  const { api, controller } = setup({
    createVariant: async () => {
      throw { response: { status: 400 } };
    }
  });

  await assert.rejects(api.createVariant("product", {}));
  assert.equal(controller.canMutate(), true);
});

test("Backend version conflict blocks further writes", async () => {
  const { api, controller } = setup({
    updateVariant: async () => {
      throw {
        response: {
          status: 409,
          data: {
            code: "PRODUCT_UPDATE_CONFLICT",
            currentVersion: 8
          }
        }
      };
    }
  });

  await assert.rejects(
    api.updateVariant("product", "variant", {})
  );

  assert.equal(controller.canMutate(), false);
});

test("Idempotent adjustment replay requires reload", async () => {
  const { api, controller } = setup({
    adjustInventory: async () => ({
      alreadyApplied: true,
      reloadRequired: true,
      productVersion: 8
    })
  });

  await assert.rejects(api.adjustInventory("product", {}));
  assert.equal(controller.canMutate(), false);
});

test("Matching inventory read is accepted", async () => {
  const { api, controller } = setup({
    getInventory: async () => ({
      productVersion: 7,
      stockQuantity: 20
    })
  });

  const result = await api.getInventory("product");

  assert.equal(result.stockQuantity, 20);
  assert.equal(controller.canMutate(), true);
});

test("External inventory version change is detected", async () => {
  const { api, controller } = setup({
    getInventory: async () => ({ productVersion: 8 })
  });

  await assert.rejects(api.getInventory("product"));
  assert.equal(controller.canMutate(), false);
});

test("Concurrent mutations through one adapter are blocked", async () => {
  let finish;

  const { api, controller } = setup({
    adjustInventory: () => new Promise(resolve => {
      finish = resolve;
    })
  });

  const pending = api.adjustInventory("product", {});

  await assert.rejects(api.adjustInventory("product", {}));

  finish({ productVersion: 8 });

  await pending;

  assert.equal(controller.getState().version, 8);
});

test("Stale read cannot overwrite newer local version", async () => {
  let finish;

  const { api, controller } = setup({
    getInventory: () => new Promise(resolve => {
      finish = resolve;
    }),

    adjustInventory: async () => ({
      productVersion: 8
    })
  });

  const pending = api.getInventory("product");

  await api.adjustInventory("product", {});

  finish({ productVersion: 7 });

  await assert.rejects(pending);

  assert.equal(controller.getState().version, 8);
  assert.equal(controller.canMutate(), true);
});
