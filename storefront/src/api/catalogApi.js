import {
  unwrapResponse,
  unwrapList,
  validateCatalogItem,
  validateProduct,
  validateProductDetail
} from "../utils/catalogResponse.js";

export function createCatalogApi(client) {
  async function list(path, params, signal, validator) {
    const response = await client.get(path, {
      params,
      signal
    });

    return unwrapList(response, validator);
  }

  return Object.freeze({
    getCategories(params = {}, signal) {
      return list(
        "/categories",
        params,
        signal,
        validateCatalogItem
      );
    },

    getCollections(params = {}, signal) {
      return list(
        "/collections",
        params,
        signal,
        validateCatalogItem
      );
    },

    getProducts(params = {}, signal) {
      return list(
        "/products",
        params,
        signal,
        validateProduct
      );
    },

    async getProduct(slug, signal) {
      if (
        typeof slug !== "string" ||
        slug.length > 220 ||
        !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)
      ) {
        throw new Error("Invalid product slug");
      }

      const response = await client.get(
        `/products/${encodeURIComponent(slug)}`,
        { signal }
      );

      return validateProductDetail(
        unwrapResponse(response).item
      );
    }
  });
}
