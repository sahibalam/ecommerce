import {
  versionRequestConfig
} from "../utils/productVersion.js";

const BASE_PATH = "/admin/products";

function validId(id) {
  if (
    typeof id !== "string" ||
    !/^[a-f0-9]{24}$/i.test(id)
  ) {
    throw new Error("Invalid product or image ID");
  }

  return id.toLowerCase();
}

function productPath(id) {
  return `${BASE_PATH}/${validId(id)}`;
}

function imagePath(id) {
  return `${productPath(id)}/images`;
}

function unwrap(response) {
  const body = response?.data;

  if (
    body?.success !== true ||
    !body.data ||
    typeof body.data !== "object"
  ) {
    throw new Error("Invalid product API response");
  }

  return body.data;
}

function unwrapItem(response) {
  const data = unwrap(response);

  if (
    !data.item ||
    typeof data.item !== "object"
  ) {
    throw new Error("Product missing from API response");
  }

  return data.item;
}

export function createProductApi(client) {
  async function changeStatus(
    id,
    action,
    expectedVersion
  ) {
    const response = await client.post(
      `${productPath(id)}/${action}`,
      {},
      ...(
        expectedVersion === undefined
          ? []
          : [versionRequestConfig(expectedVersion)]
      )
    );

    return unwrapItem(response);
  }

  return Object.freeze({
    async listProducts(params = {}, signal) {
      return unwrap(
        await client.get(BASE_PATH, {
          params,
          signal
        })
      );
    },

    async getProduct(id, signal) {
      return unwrapItem(
        await client.get(productPath(id), {
          signal
        })
      );
    },

    async createProduct(payload) {
      return unwrapItem(
        await client.post(BASE_PATH, payload)
      );
    },

    async updateProduct(id, payload, expectedVersion) {
      return unwrapItem(
        await client.patch(
          productPath(id),
          payload,
          ...(
            expectedVersion === undefined
              ? []
              : [versionRequestConfig(expectedVersion)]
          )
        )
      );
    },

    async deleteProduct(id, expectedVersion) {
      return unwrap(
        await client.delete(
          productPath(id),
          versionRequestConfig(
            expectedVersion,
            { data: {} }
          )
        )
      );
    },

    publishProduct(id, expectedVersion) {
      return changeStatus(
        id,
        "publish",
        expectedVersion
      );
    },

    unpublishProduct(id, expectedVersion) {
      return changeStatus(
        id,
        "unpublish",
        expectedVersion
      );
    },

    archiveProduct(id, expectedVersion) {
      return changeStatus(
        id,
        "archive",
        expectedVersion
      );
    },

    async listProductImages(id, signal) {
      return unwrap(
        await client.get(
          imagePath(id),
          { signal }
        )
      );
    },

    async requestImageUpload(id, payload, expectedVersion) {
      return unwrap(
        await client.post(
          `${imagePath(id)}/upload-request`,
          payload,
          ...(
            expectedVersion === undefined
              ? []
              : [versionRequestConfig(expectedVersion)]
          )
        )
      );
    },

    async confirmImageUpload(id, payload, expectedVersion) {
      return unwrap(
        await client.post(
          `${imagePath(id)}/confirm`,
          payload,
          ...(
            expectedVersion === undefined
              ? []
              : [versionRequestConfig(expectedVersion)]
          )
        )
      );
    },

    async updateProductImage(
      id,
      imageId,
      payload,
      expectedVersion
    ) {
      return unwrap(
        await client.patch(
          `${imagePath(id)}/${validId(imageId)}`,
          payload,
          ...(
            expectedVersion === undefined
              ? []
              : [versionRequestConfig(expectedVersion)]
          )
        )
      );
    },

    async reorderProductImages(
      id,
      imageIds,
      expectedVersion
    ) {
      return unwrap(
        await client.patch(
          `${imagePath(id)}/reorder`,
          { imageIds: imageIds.map(validId) },
          ...(
            expectedVersion === undefined
              ? []
              : [versionRequestConfig(expectedVersion)]
          )
        )
      );
    },

    async deleteProductImage(
      id,
      imageId,
      expectedVersion
    ) {
      return unwrap(
        await client.delete(
          `${imagePath(id)}/${validId(imageId)}`,
          versionRequestConfig(
            expectedVersion,
            { data: {} }
          )
        )
      );
    }
  });
}
