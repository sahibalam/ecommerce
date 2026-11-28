import {
  requireProductVersion,
  isValidProductVersion,
  isProductVersionConflict,
  getVersionConflictDetails,
  resolveMutationVersion,
  resolveUploadVersion
} from "./productVersion.js";

export function createProductVersionController(
  initialVersion = null
) {
  if (initialVersion !== null) {
    requireProductVersion(initialVersion);
  }

  let state = Object.freeze({
    version: initialVersion,
    conflict: null,
    uncertain: false
  });

  const listeners = new Set();

  function publish(next) {
    state = Object.freeze(next);

    for (const listener of listeners) {
      listener();
    }
  }

  function markConflict(details = {}) {
    if (state.conflict) return false;

    publish({
      ...state,
      conflict: Object.freeze({
        expectedVersion:
          isValidProductVersion(
            details.expectedVersion
          )
            ? details.expectedVersion
            : state.version,

        currentVersion:
          isValidProductVersion(
            details.currentVersion
          )
            ? details.currentVersion
            : null
      })
    });

    return false;
  }

  function markUncertain() {
    if (!state.uncertain) {
      publish({
        ...state,
        uncertain: true
      });
    }

    return false;
  }

  function canMutate() {
    return (
      isValidProductVersion(state.version) &&
      !state.conflict &&
      !state.uncertain
    );
  }

  function getExpectedVersion() {
    if (!canMutate()) {
      throw new Error(
        "Reload and review the product before saving."
      );
    }

    return state.version;
  }

  function initializeCreatedProduct(version) {
    requireProductVersion(version);

    if (
      state.version !== null ||
      state.conflict ||
      state.uncertain ||
      version !== 0
    ) {
      return markUncertain();
    }

    publish({
      ...state,
      version
    });

    return true;
  }

  function acceptMutation(expectedVersion, returnedVersion) {
    if (!canMutate()) return false;

    if (!isValidProductVersion(returnedVersion)) {
      return markUncertain();
    }

    const result = resolveMutationVersion(
      state.version,
      expectedVersion,
      returnedVersion
    );

    if (!result.accepted) {
      return markConflict({
        expectedVersion,
        currentVersion: returnedVersion
      });
    }

    publish({
      ...state,
      version: result.version
    });

    return true;
  }

  function acceptUpload(expectedVersion, result) {
    if (!canMutate()) return false;

    const resolution = resolveUploadVersion(
      state.version,
      expectedVersion,
      result
    );

    if (!resolution.accepted) {
      return markConflict({
        expectedVersion,
        currentVersion: result?.productVersion
      });
    }

    publish({
      ...state,
      version: resolution.version
    });

    return true;
  }

  function observeVersion(observedVersion) {
    if (!canMutate()) return false;

    if (!isValidProductVersion(observedVersion)) {
      return markUncertain();
    }

    // A read can detect a conflict, but must
    // never replace the loaded editor version.
    if (observedVersion !== state.version) {
      return markConflict({
        expectedVersion: state.version,
        currentVersion: observedVersion
      });
    }

    return true;
  }

  function handleError(error) {
    if (isProductVersionConflict(error)) {
      markConflict(
        getVersionConflictDetails(error) || {}
      );

      return true;
    }

    return false;
  }

  return Object.freeze({
    getState: () => state,

    subscribe(listener) {
      listeners.add(listener);

      return () => {
        listeners.delete(listener);
      };
    },

    canMutate,
    getExpectedVersion,
    initializeCreatedProduct,
    acceptMutation,
    acceptUpload,
    observeVersion,
    markConflict,
    markUncertain,
    handleError
  });
}
