import {
  requireProductVersion,
  versionRequestConfig
} from "../utils/productVersion.js";

function validId(id) {
  if (
    typeof id !== "string" ||
    !/^[a-f0-9]{24}$/i.test(id)
  ) {
    throw new Error("Invalid product or variant ID.");
  }

  return id.toLowerCase();
}

function path(id) {
  return `/admin/products/${validId(id)}`;
}

function config(version, extra = {}) {
  return versionRequestConfig(
    requireProductVersion(version),
    extra
  );
}

function unwrap(response) {
  const body = response?.data;

  if (
    body?.success !== true ||
    !body.data ||
    typeof body.data !== "object" ||
    Array.isArray(body.data)
  ) {
    throw new Error("Invalid inventory API response.");
  }

  return body.data;
}

export function createVariantInventoryApi(client) {
  return Object.freeze({
    async listVariants(id, signal) {
      return unwrap(await client.get(
        `${path(id)}/variants`,
        { signal }
      ));
    },

    async convertToVariable(id, version) {
      return unwrap(await client.post(
        `${path(id)}/convert-to-variable`,
        {},
        config(version)
      ));
    },

    async createVariant(id, payload, version) {
      return unwrap(await client.post(
        `${path(id)}/variants`,
        payload,
        config(version)
      ));
    },

    async updateVariant(id, variantId, payload, version) {
      return unwrap(await client.patch(
        `${path(id)}/variants/${validId(variantId)}`,
        payload,
        config(version)
      ));
    },

    async deleteVariant(id, variantId, version) {
      return unwrap(await client.delete(
        `${path(id)}/variants/${validId(variantId)}`,
        config(version, { data: {} })
      ));
    },

    async getInventory(id, signal) {
      return unwrap(await client.get(
        `${path(id)}/inventory`,
        { signal }
      ));
    },

    async adjustInventory(id, payload, version) {
      return unwrap(await client.post(
        `${path(id)}/inventory/adjust`,
        payload,
        config(version)
      ));
    },

    async listMovements(id, params = {}, signal) {
      return unwrap(await client.get(
        `${path(id)}/inventory/movements`,
        { params, signal }
      ));
    }
  });
}
