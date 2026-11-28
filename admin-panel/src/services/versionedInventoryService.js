export function createVersionedInventoryService(
  service,
  controller
) {
  let busy = false;

  async function mutate(operation) {
    if (busy) {
      throw new Error(
        "An inventory operation is already running."
      );
    }

    const expectedVersion =
      controller.getExpectedVersion();

    busy = true;

    try {
      const result = await operation(expectedVersion);

      // An idempotent replay may return a newer version.
      // Do not silently adopt it.
      if (
        result?.alreadyApplied ||
        result?.reloadRequired
      ) {
        controller.markUncertain();

        throw new Error(
          "Adjustment already applied. Reload inventory."
        );
      }

      if (
        !controller.acceptMutation(
          expectedVersion,
          result?.productVersion
        )
      ) {
        throw new Error(
          "Product changed. Reload before continuing."
        );
      }

      return result;

    } catch (error) {
      if (!controller.handleError(error)) {
        const status = error?.response?.status;

        if (!status || status >= 500) {
          controller.markUncertain();
        }
      }

      throw error;
    } finally {
      busy = false;
    }
  }

  async function read(operation) {
    const requestedVersion =
      controller.getExpectedVersion();

    try {
      const result = await operation();

      if (
        requestedVersion !==
        controller.getState().version
      ) {
        throw new Error(
          "Inventory response became stale."
        );
      }

      if (!controller.observeVersion(
        result?.productVersion
      )) {
        throw new Error(
          "Product changed. Reload before continuing."
        );
      }

      return result;
    } catch (error) {
      controller.handleError(error);
      throw error;
    }
  }

  return Object.freeze({
    listVariants(id, signal) {
      return read(() =>
        service.listVariants(id, signal)
      );
    },

    getInventory(id, signal) {
      return read(() =>
        service.getInventory(id, signal)
      );
    },

    convertToVariable(id) {
      return mutate(version =>
        service.convertToVariable(id, version)
      );
    },

    createVariant(id, payload) {
      return mutate(version =>
        service.createVariant(id, payload, version)
      );
    },

    updateVariant(id, variantId, payload) {
      return mutate(version =>
        service.updateVariant(
          id, variantId, payload, version
        )
      );
    },

    deleteVariant(id, variantId) {
      return mutate(version =>
        service.deleteVariant(id, variantId, version)
      );
    },

    adjustInventory(id, payload) {
      return mutate(version =>
        service.adjustInventory(id, payload, version)
      );
    },

    listMovements(id, params, signal) {
      return service.listMovements(id, params, signal);
    }
  });
}
