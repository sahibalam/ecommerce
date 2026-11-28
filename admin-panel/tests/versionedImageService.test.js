import test from "node:test";
import assert from "node:assert/strict";

import {
  createVersionedImageService
} from "../src/services/versionedImageService.js";

import {
  createProductVersionController
} from "../src/utils/productVersionController.js";

for (const method of [
  "updateProductImage",
  "reorderProductImages",
  "deleteProductImage"
]) {
  test(`${method} forwards and advances version`, async () => {
    const controller =
      createProductVersionController(5);

    const service = createVersionedImageService({
      async [method](...args) {
        assert.equal(args.at(-1), 5);
        return { productVersion: 6 };
      }
    }, controller);

    await service[method]("product");

    assert.equal(
      controller.getExpectedVersion(),
      6
    );
  });

  test(`${method} rejects stale version`, async () => {
    const controller =
      createProductVersionController(5);

    const service = createVersionedImageService({
      async [method]() {
        throw {
          response: {
            status: 409,
            data: {
              code: "PRODUCT_UPDATE_CONFLICT",
              expectedVersion: 5,
              currentVersion: 6
            }
          }
        };
      }
    }, controller);

    await assert.rejects(
      () => service[method]("product")
    );

    assert.equal(controller.canMutate(), false);
    assert.equal(controller.getState().version, 5);
  });
}

test("Upload reservation does not advance version", async () => {
  const controller =
    createProductVersionController(5);

  const service = createVersionedImageService({
    async requestImageUpload(...args) {
      assert.equal(args.at(-1), 5);
      return { productVersion: 5 };
    }
  }, controller);

  await service.requestImageUpload("product", {});

  assert.equal(controller.getExpectedVersion(), 5);
});

test("Sequential uploads use latest accepted version", async () => {
  const controller =
    createProductVersionController(5);

  const service = createVersionedImageService({
    async confirmImageUpload(...args) {
      const version = args.at(-1);

      return {
        processingProductVersion: version,
        productVersion: version + 1,
        concurrentProductChange: false
      };
    }
  }, controller);

  await service.confirmImageUpload("product", {});
  await service.confirmImageUpload("product", {});

  assert.equal(controller.getExpectedVersion(), 7);
});

test("Concurrent upload blocks further mutations", async () => {
  const controller =
    createProductVersionController(5);

  const service = createVersionedImageService({
    async confirmImageUpload() {
      return {
        processingProductVersion: 5,
        productVersion: 7,
        concurrentProductChange: true
      };
    }
  }, controller);

  await assert.rejects(
    () => service.confirmImageUpload("product", {})
  );

  assert.equal(controller.canMutate(), false);
  assert.equal(controller.getState().version, 5);
});

test("Network failure blocks unsafe mutation retry", async () => {
  const controller =
    createProductVersionController(5);

  let calls = 0;

  const service = createVersionedImageService({
    async updateProductImage() {
      calls++;
      throw new Error("Connection lost");
    }
  }, controller);

  await assert.rejects(
    () => service.updateProductImage("product")
  );

  await assert.rejects(
    () => service.updateProductImage("product")
  );

  assert.equal(calls, 1);
  assert.equal(controller.getState().uncertain, true);
});
