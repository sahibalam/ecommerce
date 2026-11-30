import test from "node:test";
import assert from "node:assert/strict";

import {
  normalizeWhatsAppNumber,
  buildWhatsAppUrl,
  buildGeneralEnquiry,
  buildProductEnquiry,
  safeProductUrl
} from "../../src/utils/whatsapp.js";

import { validateEnv } from "../../src/config/validateEnv.js";

const env = {
  VITE_API_BASE_URL: "http://localhost:5000/api/v1"
};

test("normalizes international number", () => {
  assert.equal(
    normalizeWhatsAppNumber("+91 98765-43210"),
    "919876543210"
  );
});

test("rejects invalid numbers", () => {
  for (const value of [
    "", null, undefined, "abc", "0123456789",
    "123", "1234567890123456", "91/9876543210",
    "91+9876543210", "javascript:alert(1)"
  ]) {
    assert.equal(normalizeWhatsAppNumber(value), "");
  }
});

test("invalid number produces no link", () => {
  assert.equal(buildWhatsAppUrl(""), null);
});

test("encodes WhatsApp message correctly", () => {
  const url = new URL(
    buildWhatsAppUrl("+919876543210", "Hi & hello!")
  );

  assert.equal(url.origin, "https://wa.me");
  assert.equal(url.pathname, "/919876543210");
  assert.equal(url.searchParams.get("text"), "Hi & hello!");
});

test("general enquiry includes brand", () => {
  assert.match(
    buildGeneralEnquiry("Beauty Commerce"),
    /Beauty Commerce/
  );
});

test("product enquiry includes product and variant", () => {
  const message = buildProductEnquiry({
    productName: "Vitamin C Face Serum",
    variantLabel: "30 ml",
    productUrl: "https://shop.example.com/products/serum"
  });

  assert.ok(message.includes("Vitamin C Face Serum"));
  assert.ok(message.includes("30 ml"));
  assert.ok(message.includes(
    "https://shop.example.com/products/serum"
  ));
});

test("product URL removes query and hash", () => {
  assert.equal(
    safeProductUrl("https://shop.example.com/products/serum?token=secret#test"),
    "https://shop.example.com/products/serum"
  );
});

test("rejects private and unsafe URLs", () => {
  for (const url of [
    "javascript:alert(1)",
    "https://shop.example.com/account/orders/123",
    "https://user:pass@shop.example.com/products/serum",
    "https://shop.example.com/checkout",
    "https://shop.example.com/products/"
  ]) {
    assert.equal(safeProductUrl(url), "");
  }
});

test("missing WhatsApp number is allowed", () => {
  assert.equal(validateEnv(env).WHATSAPP_NUMBER, "");
});

test("configured number is normalized", () => {
  assert.equal(
    validateEnv({
      ...env,
      VITE_WHATSAPP_NUMBER: "+91 9876543210"
    }).WHATSAPP_NUMBER,
    "919876543210"
  );
});

test("invalid configuration is rejected", () => {
  assert.throws(() => validateEnv({
    ...env,
    VITE_WHATSAPP_NUMBER: "invalid"
  }), /Invalid storefront WhatsApp number/);
});
