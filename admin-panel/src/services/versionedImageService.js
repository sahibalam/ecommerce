export function createVersionedImageService(
  service,
  controller
) {
  function conflict() {
    return new Error(
      "Product changed. Reload before continuing."
    );
  }

  async function mutate(method, args, upload = false) {
    const version = controller.getExpectedVersion();

    try {
      const result = await service[method](
        ...args,
        version
      );

      const accepted = upload
        ? controller.acceptUpload(version, result)
        : controller.acceptMutation(
            version,
            result.productVersion
          );

      if (!accepted) throw conflict();

      return result;
    } catch (error) {
      if (!controller.handleError(error)) {
        if (
          !error.response ||
          error.response.status >= 500
        ) {
          if (!controller.getState().conflict) {
            controller.markUncertain();
          }
        }
      }

      throw error;
    }
  }

  return {
    async requestImageUpload(...args) {
      const version =
        controller.getExpectedVersion();

      try {
        const result =
          await service.requestImageUpload(
            ...args,
            version
          );

        if (
          !controller.observeVersion(
            result.productVersion
          )
        ) {
          throw conflict();
        }

        return result;
      } catch (error) {
        controller.handleError(error);
        throw error;
      }
    },

    confirmImageUpload(...args) {
      return mutate(
        "confirmImageUpload",
        args,
        true
      );
    },

    updateProductImage(...args) {
      return mutate("updateProductImage", args);
    },

    reorderProductImages(...args) {
      return mutate("reorderProductImages", args);
    },

    deleteProductImage(...args) {
      return mutate("deleteProductImage", args);
    }
  };
}
