export const PRODUCT_VERSION_HEADER =
  "X-Product-Version";

export function isValidProductVersion(value) {
  return Number.isSafeInteger(value) &&
    value >= 0;
}

export function requireProductVersion(value) {
  if (!isValidProductVersion(value)) {
    throw new Error(
      "Product version is unavailable. Reload the product."
    );
  }

  return value;
}

export function getProductVersion(product) {
  return requireProductVersion(product?.__v);
}

// Temporary compatibility until every UI caller
// has been migrated to version-aware requests.
export function versionRequestConfig(
  expectedVersion,
  config = {}
) {
  if (expectedVersion === undefined) {
    return config;
  }

  const version =
    requireProductVersion(expectedVersion);

  return {
    ...config,

    headers: {
      ...config.headers,

      [PRODUCT_VERSION_HEADER]:
        String(version)
    }
  };
}

export function isProductVersionConflict(error) {
  const status = error?.response?.status;
  const code = error?.response?.data?.code;

  return status === 409 && [
    "PRODUCT_UPDATE_CONFLICT",
    "IMAGE_UPDATE_CONFLICT",
    "IMAGE_UPLOAD_VERSION_CONFLICT"
  ].includes(code);
}

export function getVersionConflictDetails(error) {
  if (!isProductVersionConflict(error)) {
    return null;
  }

  const data = error.response.data;

  return {
    expectedVersion:
      isValidProductVersion(data.expectedVersion)
        ? data.expectedVersion
        : null,

    currentVersion:
      isValidProductVersion(data.currentVersion)
        ? data.currentVersion
        : null
  };
}

export function resolveMutationVersion(
  currentVersion,
  expectedVersion,
  returnedVersion
) {
  requireProductVersion(currentVersion);
  requireProductVersion(expectedVersion);
  requireProductVersion(returnedVersion);

  // Never accept a response from an older operation.
  if (currentVersion !== expectedVersion) {
    return {
      accepted: false,
      version: currentVersion,
      conflict: true
    };
  }

  // A no-op mutation may retain the same version.
  // A normal mutation may increment it once.
  if (
    returnedVersion < expectedVersion ||
    returnedVersion - expectedVersion > 1
  ) {
    return {
      accepted: false,
      version: currentVersion,
      conflict: true
    };
  }

  return {
    accepted: true,
    version: returnedVersion,
    conflict: false
  };
}

export function resolveUploadVersion(
  currentVersion,
  expectedVersion,
  result
) {
  requireProductVersion(currentVersion);
  requireProductVersion(expectedVersion);

  if (
    result?.concurrentProductChange !== false ||
    result?.processingProductVersion !== expectedVersion ||
    !isValidProductVersion(result?.productVersion) ||
    result.productVersion - expectedVersion !== 1
  ) {
    return {
      accepted: false,
      version: currentVersion,
      conflict: true
    };
  }

  return resolveMutationVersion(
    currentVersion,
    expectedVersion,
    result.productVersion
  );
}

export function compareObservedVersion(
  currentVersion,
  observedVersion
) {
  requireProductVersion(currentVersion);
  requireProductVersion(observedVersion);

  return {
    version: currentVersion,
    changed: currentVersion !== observedVersion
  };
}
