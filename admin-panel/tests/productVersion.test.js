import test from "node:test";
import assert from "node:assert/strict";

import {
  isValidProductVersion,
  requireProductVersion,
  getProductVersion,
  versionRequestConfig,
  isProductVersionConflict,
  getVersionConflictDetails,
  resolveMutationVersion,
  resolveUploadVersion,
  compareObservedVersion
} from "../src/utils/productVersion.js";

for (const value of [
  0, 1, 100, Number.MAX_SAFE_INTEGER
]) {
  test(`Valid version: ${value}`, () => {
    assert.equal(
      isValidProductVersion(value),
      true
    );

    assert.equal(
      requireProductVersion(value),
      value
    );
  });
}

for (const value of [
  undefined,
  null,
  -1,
  1.5,
  "1",
  NaN,
  Infinity,
  Number.MAX_SAFE_INTEGER + 1,
  {},
  []
]) {
  test(`Invalid version: ${String(value)}`, () => {
    assert.equal(
      isValidProductVersion(value),
      false
    );

    assert.throws(
      () => requireProductVersion(value)
    );
  });
}

test("Read initial product version", () => {
  assert.equal(
    getProductVersion({ __v: 0 }),
    0
  );
});

test("Missing product version rejected", () => {
  assert.throws(
    () => getProductVersion({})
  );
});

test("Version zero included in request header", () => {
  assert.deepEqual(
    versionRequestConfig(0),
    {
      headers: {
        "X-Product-Version": "0"
      }
    }
  );
});

test("Request configuration preserves existing headers", () => {
  assert.deepEqual(
    versionRequestConfig(5, {
      data: {},
      headers: {
        Accept: "application/json"
      }
    }),
    {
      data: {},
      headers: {
        Accept: "application/json",
        "X-Product-Version": "5"
      }
    }
  );
});

test("Temporary compatibility preserves request config", () => {
  const config = { data: {} };

  assert.equal(
    versionRequestConfig(undefined, config),
    config
  );
});

test("Explicit invalid request version rejected", () => {
  assert.throws(
    () => versionRequestConfig(null)
  );
});

function conflict(code, status = 409, details = {}) {
  return {
    response: {
      status,
      data: {
        code,
        ...details
      }
    }
  };
}

for (const code of [
  "PRODUCT_UPDATE_CONFLICT",
  "IMAGE_UPDATE_CONFLICT",
  "IMAGE_UPLOAD_VERSION_CONFLICT"
]) {
  test(`Recognize conflict: ${code}`, () => {
    assert.equal(
      isProductVersionConflict(conflict(code)),
      true
    );
  });
}

test("Unrelated business conflict not classified as version conflict", () => {
  assert.equal(
    isProductVersionConflict(
      conflict("PRODUCT_ARCHIVED")
    ),
    false
  );
});

test("Network error not classified as version conflict", () => {
  assert.equal(
    isProductVersionConflict(new Error("Network")),
    false
  );
});

test("Wrong HTTP status not classified as version conflict", () => {
  assert.equal(
    isProductVersionConflict(
      conflict("PRODUCT_UPDATE_CONFLICT", 500)
    ),
    false
  );
});

test("Safe conflict metadata extracted", () => {
  assert.deepEqual(
    getVersionConflictDetails(
      conflict("PRODUCT_UPDATE_CONFLICT", 409, {
        expectedVersion: 5,
        currentVersion: 7
      })
    ),
    {
      expectedVersion: 5,
      currentVersion: 7
    }
  );
});

test("Invalid conflict metadata ignored", () => {
  assert.deepEqual(
    getVersionConflictDetails(
      conflict("PRODUCT_UPDATE_CONFLICT", 409, {
        expectedVersion: "5",
        currentVersion: -1
      })
    ),
    {
      expectedVersion: null,
      currentVersion: null
    }
  );
});

test("Unrelated error returns no conflict details", () => {
  assert.equal(
    getVersionConflictDetails(new Error()),
    null
  );
});

test("Successful mutation advances one version", () => {
  assert.deepEqual(
    resolveMutationVersion(5, 5, 6),
    {
      accepted: true,
      version: 6,
      conflict: false
    }
  );
});

test("No-op mutation may retain version", () => {
  assert.deepEqual(
    resolveMutationVersion(5, 5, 5),
    {
      accepted: true,
      version: 5,
      conflict: false
    }
  );
});

test("Older response cannot replace current version", () => {
  assert.deepEqual(
    resolveMutationVersion(7, 5, 6),
    {
      accepted: false,
      version: 7,
      conflict: true
    }
  );
});

test("Unexpected version jump rejected", () => {
  assert.equal(
    resolveMutationVersion(5, 5, 8).accepted,
    false
  );
});

test("Version regression rejected", () => {
  assert.equal(
    resolveMutationVersion(5, 5, 4).accepted,
    false
  );
});

test("Missing mutation response version rejected", () => {
  assert.throws(
    () => resolveMutationVersion(5, 5, undefined)
  );
});

const upload = {
  processingProductVersion: 5,
  productVersion: 6,
  concurrentProductChange: false
};

test("Normal upload advances editor version", () => {
  assert.deepEqual(
    resolveUploadVersion(5, 5, upload),
    {
      accepted: true,
      version: 6,
      conflict: false
    }
  );
});

test("Concurrent upload cannot advance editor version", () => {
  assert.deepEqual(
    resolveUploadVersion(5, 5, {
      ...upload,
      productVersion: 7,
      concurrentProductChange: true
    }),
    {
      accepted: false,
      version: 5,
      conflict: true
    }
  );
});

test("Upload processing version mismatch rejected", () => {
  assert.equal(
    resolveUploadVersion(5, 5, {
      ...upload,
      processingProductVersion: 4
    }).accepted,
    false
  );
});

test("Missing upload completion version rejected", () => {
  assert.equal(
    resolveUploadVersion(5, 5, {
      ...upload,
      productVersion: null
    }).accepted,
    false
  );
});

test("Missing concurrent change flag rejected", () => {
  assert.equal(
    resolveUploadVersion(5, 5, {
      processingProductVersion: 5,
      productVersion: 6
    }).accepted,
    false
  );
});

test("Upload response with unexpected version jump rejected", () => {
  assert.equal(
    resolveUploadVersion(5, 5, {
      ...upload,
      productVersion: 8
    }).accepted,
    false
  );
});

test("Delayed upload response cannot replace current version", () => {
  assert.equal(
    resolveUploadVersion(7, 5, upload).accepted,
    false
  );
});

test("Completed upload retry can use original completion version", () => {
  assert.equal(
    resolveUploadVersion(5, 5, {
      ...upload,
      alreadyCompleted: true
    }).accepted,
    true
  );
});

test("Preview refresh never advances editor version", () => {
  assert.deepEqual(
    compareObservedVersion(5, 8),
    {
      version: 5,
      changed: true
    }
  );
});

test("Matching observed version is unchanged", () => {
  assert.deepEqual(
    compareObservedVersion(5, 5),
    {
      version: 5,
      changed: false
    }
  );
});

test("Older observed version cannot regress editor version", () => {
  assert.deepEqual(
    compareObservedVersion(5, 4),
    {
      version: 5,
      changed: true
    }
  );
});
