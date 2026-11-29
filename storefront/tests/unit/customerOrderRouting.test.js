import test from "node:test";
import assert from "node:assert/strict";

import {
  safeAccountDestination
} from "../../src/utils/customerAuthValidation.js";

import {
  getRouteSeo
} from "../../src/utils/seo.js";

const ORDER_ID = "6b0bf637513d7d30534c7986";
const ORDER_PATH = `/account/orders/${ORDER_ID}`;

test("My Orders is an allowed login destination", () => {
  assert.equal(
    safeAccountDestination("/account/orders"),
    "/account/orders"
  );
});

test("Valid order details destination is preserved", () => {
  assert.equal(
    safeAccountDestination(ORDER_PATH),
    ORDER_PATH
  );
});

test("Uppercase order ID is supported", () => {
  const path = `/account/orders/${ORDER_ID.toUpperCase()}`;

  assert.equal(
    safeAccountDestination(path),
    path
  );
});

test("Existing account destinations are preserved", () => {
  for (const path of [
    "/account",
    "/account/security",
    "/account/addresses"
  ]) {
    assert.equal(safeAccountDestination(path), path);
  }
});

const invalidDestinations = [
  "/account/orders/invalid",
  "/account/orders/",
  "/account/orders/123",
  `${ORDER_PATH}/extra`,
  `${ORDER_PATH}?redirect=external`,
  `${ORDER_PATH}#fragment`,
  `${ORDER_PATH}\n`,
  "/account/orders/../../login",
  "https://example.com",
  `https://example.com${ORDER_PATH}`,
  "//example.com",
  "/account/orders/%2e%2e",
  "/account/orders\\external",
  null,
  undefined,
  123,
  {},
  []
];

for (const [index, destination] of invalidDestinations.entries()) {
  test(`Unsafe order destination rejected: ${index + 1}`, () => {
    assert.equal(
      safeAccountDestination(destination),
      "/account"
    );
  });
}

test("My Orders page is private and non-indexable", () => {
  const seo = getRouteSeo(
    "/account/orders",
    "",
    "Beauty Commerce"
  );

  assert.equal(
    seo.title,
    "My Orders | Beauty Commerce"
  );

  assert.equal(seo.indexable, false);
});

test("Order Details page is private and non-indexable", () => {
  const seo = getRouteSeo(
    ORDER_PATH,
    "",
    "Beauty Commerce"
  );

  assert.equal(
    seo.title,
    "Order Details | Beauty Commerce"
  );

  assert.equal(seo.indexable, false);
});

test("Order ID is not exposed in SEO metadata", () => {
  const seo = getRouteSeo(
    ORDER_PATH,
    "",
    "Beauty Commerce"
  );

  assert.equal(
    JSON.stringify(seo).includes(ORDER_ID),
    false
  );
});

test("Invalid order route remains non-indexable", () => {
  const seo = getRouteSeo(
    "/account/orders/invalid",
    "",
    "Beauty Commerce"
  );

  assert.equal(seo.indexable, false);
});

test("Public product listing SEO remains unchanged", () => {
  const seo = getRouteSeo(
    "/products",
    "",
    "Beauty Commerce"
  );

  assert.equal(seo.indexable, true);
});
