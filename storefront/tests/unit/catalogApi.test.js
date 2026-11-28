import { test } from "node:test";
import assert from "node:assert/strict";
import { createCatalogApi } from "../../src/api/catalogApi.js";

const item = {
  id: "aaaaaaaaaaaaaaaaaaaaaaaa",
  name: "Test Serum",
  slug: "test-serum",
  productType: "simple",
  currency: "INR",
  inStock: true,
  price: {
    min: 49900,
    max: 49900,
    minMrp: 69900,
    maxMrp: 69900
  },
  images: [],
  variants: []
};

function mockClient(detail = false) {
  const calls = [];

  const client = {
    async get(path, config) {
      calls.push({ path, config });

      return {
        data: {
          success: true,
          data: detail
            ? { item }
            : {
                items: [item],
                pagination: {
                  page: 1,
                  limit: 20,
                  total: 1,
                  totalPages: 1
                }
              }
        }
      };
    }
  };

  return { client, calls };
}

for (const [method, path] of [
  ["getCategories", "/categories"],
  ["getCollections", "/collections"],
  ["getProducts", "/products"]
]) {
  test(`${method} uses correct public endpoint`, async () => {
    const { client, calls } = mockClient();
    const api = createCatalogApi(client);
    const controller = new AbortController();

    const result = await api[method](
      { page: 1, limit: 20 },
      controller.signal
    );

    assert.equal(calls[0].path, path);
    assert.equal(calls[0].config.params.page, 1);
    assert.equal(
      calls[0].config.signal,
      controller.signal
    );

    assert.equal(result.items.length, 1);
  });
}

test("Product details endpoint", async () => {
  const { client, calls } = mockClient(true);
  const api = createCatalogApi(client);

  const result = await api.getProduct("test-serum");

  assert.equal(calls[0].path, "/products/test-serum");
  assert.equal(result.name, "Test Serum");
});

for (const slug of [
  "",
  "../admin",
  "test/serum",
  "test?secret=true",
  "https://example.com",
  "a".repeat(221)
]) {
  test(`Invalid slug rejected: ${slug}`, async () => {
    const { client, calls } = mockClient();
    const api = createCatalogApi(client);

    await assert.rejects(() => api.getProduct(slug));

    assert.equal(calls.length, 0);
  });
}

test("API network errors propagate", async () => {
  const api = createCatalogApi({
    async get() {
      throw new Error("Network unavailable");
    }
  });

  await assert.rejects(
    () => api.getProducts(),
    /Network unavailable/
  );
});
