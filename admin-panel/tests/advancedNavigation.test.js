import test from "node:test";
import assert from "node:assert/strict";

import {
  createNavigationRegistry,
  canSaveAndLeave,
  hasPendingInputs,
  getLogoutDecision
} from "../src/utils/navigationRegistry.js";

test("Empty registry is clean", () => {
  assert.deepEqual(
    createNavigationRegistry().getState(),
    { dirty: false, busy: false, uncertain: false }
  );
});

for (const field of ["dirty", "busy", "uncertain"]) {
  test(`Registry detects ${field}`, () => {
    const registry = createNavigationRegistry();

    registry.register("editor", () => ({
      [field]: true
    }));

    assert.equal(registry.getState()[field], true);
  });
}

test("Registry combines independent guards", () => {
  const registry = createNavigationRegistry();

  registry.register("form", () => ({ dirty: true }));
  registry.register("image", () => ({ busy: true }));
  registry.register("lifecycle", () => ({ uncertain: true }));

  assert.deepEqual(registry.getState(), {
    dirty: true,
    busy: true,
    uncertain: true
  });
});

test("Unmount removes registered protection", () => {
  const registry = createNavigationRegistry();

  const cleanup = registry.register(
    "editor",
    () => ({ dirty: true })
  );

  cleanup();

  assert.equal(registry.getState().dirty, false);
});

test("Old cleanup cannot remove replacement guard", () => {
  const registry = createNavigationRegistry();

  const cleanup = registry.register(
    "editor",
    () => ({ dirty: true })
  );

  registry.register("editor", () => ({ busy: true }));

  cleanup();

  assert.equal(registry.getState().busy, true);
});

test("Registry reads current guard state", () => {
  const registry = createNavigationRegistry();

  let dirty = true;

  registry.register("editor", () => ({ dirty }));

  assert.equal(registry.getState().dirty, true);

  dirty = false;

  assert.equal(registry.getState().dirty, false);
});

test("Clean form does not require Save and Leave", () => {
  assert.equal(canSaveAndLeave(), false);
});

test("Dirty idle form can Save and Leave", () => {
  assert.equal(canSaveAndLeave({ dirty: true }), true);
});

for (const field of [
  "busy",
  "uncertain",
  "independentDirty"
]) {
  test(`Save and Leave blocked by ${field}`, () => {
    assert.equal(
      canSaveAndLeave({
        dirty: true,
        [field]: true
      }),
      false
    );
  });
}

test("Unavailable save prevents Save and Leave", () => {
  assert.equal(
    canSaveAndLeave({
      dirty: true,
      saveAvailable: false
    }),
    false
  );
});

test("No pending inputs is clean", () => {
  assert.equal(hasPendingInputs(), false);
});

test("Empty pending inputs are clean", () => {
  assert.equal(
    hasPendingInputs({ benefits: "", skin: "" }),
    false
  );
});

for (const [field, value] of [
  ["benefits", "Hydration"],
  ["skin", "Sensitive"],
  ["hair", "Curly"]
]) {
  test(`Incomplete ${field} input protected`, () => {
    assert.equal(
      hasPendingInputs({ [field]: value }),
      true
    );
  });
}

test("Clearing pending input removes protection", () => {
  assert.equal(
    hasPendingInputs({ benefits: "" }),
    false
  );
});

test("Whitespace input remains protected", () => {
  assert.equal(
    hasPendingInputs({ benefits: " " }),
    true
  );
});

test("Clean editor allows logout", () => {
  assert.equal(getLogoutDecision(), "allow");
});

test("Dirty editor requires logout confirmation", () => {
  assert.equal(
    getLogoutDecision({ dirty: true }),
    "confirm"
  );
});

test("Uncertain operation requires logout confirmation", () => {
  assert.equal(
    getLogoutDecision({ uncertain: true }),
    "confirm"
  );
});

test("Busy operation prevents logout", () => {
  assert.equal(
    getLogoutDecision({ busy: true }),
    "blocked"
  );
});

test("Busy operation takes priority over dirty state", () => {
  assert.equal(
    getLogoutDecision({
      busy: true,
      dirty: true,
      uncertain: true
    }),
    "blocked"
  );
});
