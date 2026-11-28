import test from "node:test";
import assert from "node:assert/strict";

import {
  createProductVersionController
} from "../src/utils/productVersionController.js";

test("Existing editor initializes with loaded version", () => {
  const controller =
    createProductVersionController(5);

  assert.equal(
    controller.getExpectedVersion(),
    5
  );

  assert.equal(controller.canMutate(), true);
});

test("Version zero is a valid editor version", () => {
  const controller =
    createProductVersionController(0);

  assert.equal(
    controller.getExpectedVersion(),
    0
  );
});

test("New product starts without mutation version", () => {
  const controller =
    createProductVersionController();

  assert.equal(controller.canMutate(), false);

  assert.throws(
    () => controller.getExpectedVersion()
  );
});

test("Invalid initial version rejected", () => {
  assert.throws(
    () => createProductVersionController(-1)
  );
});

test("Created product initializes version zero", () => {
  const controller =
    createProductVersionController();

  assert.equal(
    controller.initializeCreatedProduct(0),
    true
  );

  assert.equal(
    controller.getExpectedVersion(),
    0
  );
});

test("Created product cannot initialize unexpected version", () => {
  const controller =
    createProductVersionController();

  assert.equal(
    controller.initializeCreatedProduct(3),
    false
  );

  assert.equal(
    controller.getState().uncertain,
    true
  );
});

test("Existing editor cannot silently reinitialize", () => {
  const controller =
    createProductVersionController(5);

  assert.equal(
    controller.initializeCreatedProduct(0),
    false
  );

  assert.equal(
    controller.getState().version,
    5
  );
});

test("Successful mutation advances version", () => {
  const controller =
    createProductVersionController(5);

  assert.equal(
    controller.acceptMutation(5, 6),
    true
  );

  assert.equal(
    controller.getExpectedVersion(),
    6
  );
});

test("No-op mutation preserves version", () => {
  const controller =
    createProductVersionController(5);

  assert.equal(
    controller.acceptMutation(5, 5),
    true
  );

  assert.equal(
    controller.getExpectedVersion(),
    5
  );
});

test("Delayed response blocks further mutation", () => {
  const controller =
    createProductVersionController(7);

  assert.equal(
    controller.acceptMutation(5, 6),
    false
  );

  assert.equal(controller.canMutate(), false);
  assert.equal(controller.getState().version, 7);
});

test("Unexpected version jump preserves loaded version", () => {
  const controller =
    createProductVersionController(5);

  assert.equal(
    controller.acceptMutation(5, 8),
    false
  );

  assert.equal(controller.getState().version, 5);
  assert.equal(controller.canMutate(), false);
});

test("Missing response version marks uncertainty", () => {
  const controller =
    createProductVersionController(5);

  assert.equal(
    controller.acceptMutation(5, undefined),
    false
  );

  assert.equal(
    controller.getState().uncertain,
    true
  );

  assert.equal(controller.canMutate(), false);
});

test("Normal upload advances version", () => {
  const controller =
    createProductVersionController(5);

  assert.equal(
    controller.acceptUpload(5, {
      processingProductVersion: 5,
      productVersion: 6,
      concurrentProductChange: false
    }),
    true
  );

  assert.equal(
    controller.getExpectedVersion(),
    6
  );
});

test("Concurrent upload blocks mutation", () => {
  const controller =
    createProductVersionController(5);

  assert.equal(
    controller.acceptUpload(5, {
      processingProductVersion: 5,
      productVersion: 7,
      concurrentProductChange: true
    }),
    false
  );

  assert.equal(controller.getState().version, 5);
  assert.equal(controller.canMutate(), false);
});

test("Missing upload metadata cannot advance version", () => {
  const controller =
    createProductVersionController(5);

  assert.equal(
    controller.acceptUpload(5, {}),
    false
  );

  assert.equal(controller.canMutate(), false);
});

test("Matching read version does not change state", () => {
  const controller =
    createProductVersionController(5);

  const before = controller.getState();

  assert.equal(
    controller.observeVersion(5),
    true
  );

  assert.equal(
    controller.getState(),
    before
  );
});

test("Newer read detects conflict without advancing version", () => {
  const controller =
    createProductVersionController(5);

  assert.equal(
    controller.observeVersion(8),
    false
  );

  assert.equal(controller.getState().version, 5);

  assert.deepEqual(
    controller.getState().conflict,
    {
      expectedVersion: 5,
      currentVersion: 8
    }
  );
});

test("Older read cannot regress loaded version", () => {
  const controller =
    createProductVersionController(5);

  assert.equal(
    controller.observeVersion(4),
    false
  );

  assert.equal(controller.getState().version, 5);
});

test("Invalid read version marks uncertainty", () => {
  const controller =
    createProductVersionController(5);

  controller.observeVersion(null);

  assert.equal(
    controller.getState().uncertain,
    true
  );
});

test("Backend conflict metadata preserved", () => {
  const controller =
    createProductVersionController(5);

  assert.equal(
    controller.handleError({
      response: {
        status: 409,
        data: {
          code: "PRODUCT_UPDATE_CONFLICT",
          expectedVersion: 5,
          currentVersion: 7
        }
      }
    }),
    true
  );

  assert.deepEqual(
    controller.getState().conflict,
    {
      expectedVersion: 5,
      currentVersion: 7
    }
  );
});

test("Unrelated error does not create version conflict", () => {
  const controller =
    createProductVersionController(5);

  assert.equal(
    controller.handleError({
      response: {
        status: 409,
        data: {
          code: "PRODUCT_ARCHIVED"
        }
      }
    }),
    false
  );

  assert.equal(controller.canMutate(), true);
});

test("Conflict cannot be cleared by later response", () => {
  const controller =
    createProductVersionController(5);

  controller.markConflict({
    currentVersion: 7
  });

  assert.equal(
    controller.acceptMutation(5, 6),
    false
  );

  assert.equal(controller.canMutate(), false);
  assert.equal(controller.getState().version, 5);
});

test("Uncertainty cannot be cleared by later response", () => {
  const controller =
    createProductVersionController(5);

  controller.markUncertain();

  assert.equal(
    controller.acceptMutation(5, 6),
    false
  );

  assert.equal(controller.canMutate(), false);
});

test("Subscribers receive synchronous version updates", () => {
  const controller =
    createProductVersionController(5);

  const observed = [];

  controller.subscribe(() => {
    observed.push(
      controller.getState().version
    );
  });

  controller.acceptMutation(5, 6);
  controller.acceptMutation(6, 7);

  assert.deepEqual(observed, [6, 7]);
});

test("Unsubscribe prevents further notifications", () => {
  const controller =
    createProductVersionController(5);

  let calls = 0;

  const unsubscribe = controller.subscribe(() => {
    calls += 1;
  });

  controller.acceptMutation(5, 6);

  unsubscribe();

  controller.acceptMutation(6, 7);

  assert.equal(calls, 1);
});

test("Conflict state is immutable", () => {
  const controller =
    createProductVersionController(5);

  controller.markConflict({
    currentVersion: 7
  });

  assert.equal(
    Object.isFrozen(controller.getState()),
    true
  );

  assert.equal(
    Object.isFrozen(
      controller.getState().conflict
    ),
    true
  );
});

test("Separate editors have independent version states", () => {
  const first =
    createProductVersionController(5);

  const second =
    createProductVersionController(5);

  first.acceptMutation(5, 6);

  assert.equal(first.getExpectedVersion(), 6);
  assert.equal(second.getExpectedVersion(), 5);
});

test("Conflict requires a newly loaded editor controller", () => {
  const previous =
    createProductVersionController(5);

  previous.markConflict({
    currentVersion: 7
  });

  const reloaded =
    createProductVersionController(7);

  assert.equal(previous.canMutate(), false);
  assert.equal(reloaded.canMutate(), true);
  assert.equal(reloaded.getExpectedVersion(), 7);
});
