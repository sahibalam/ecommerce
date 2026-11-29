import test from "node:test";
import assert from "node:assert/strict";
import { getRouteSeo } from "../../src/utils/seo.js";

const routes = [
  ["/login", "Sign In"],
  ["/register", "Create Account"],
  ["/account", "My Account"],
  ["/account/security", "Account Security"],
  ["/account/addresses", "Saved Addresses"]
];

for (const [path, title] of routes) {
  test(`${path}: correct title and no indexing`, () => {
    const seo = getRouteSeo(path, "", "Beauty Commerce");

    assert.equal(
      seo.title,
      `${title} | Beauty Commerce`
    );

    assert.equal(seo.indexable, false);
  });
}

test("Customer pages remain non-indexable with query parameters", () => {
  for (const [path] of routes) {
    assert.equal(
      getRouteSeo(path, "?test=1", "Beauty Commerce").indexable,
      false
    );
  }
});

test("Unknown account routes retain not-found title", () => {
  assert.equal(
    getRouteSeo(
      "/account/unknown",
      "",
      "Beauty Commerce"
    ).title,
    "Page Not Found | Beauty Commerce"
  );
});

test("Storefront homepage remains indexable", () => {
  assert.equal(
    getRouteSeo("/", "", "Beauty Commerce").indexable,
    true
  );
});
