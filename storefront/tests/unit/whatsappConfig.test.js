import test from "node:test";
import assert from "node:assert/strict";

import {
  parseWhatsAppConfig
} from "../../src/utils/whatsappConfig.js";

const disabled = {
  enabled: false,
  whatsappNumber: ""
};

function response(config) {
  return {
    success: true,
    data: { whatsapp: config }
  };
}

test("valid enabled configuration", () => {
  const config = {
    enabled: true,
    whatsappNumber: "919999999999"
  };

  assert.deepEqual(
    parseWhatsAppConfig(response(config)),
    config
  );
});

test("master disable hides WhatsApp number", () => {
  assert.deepEqual(
    parseWhatsAppConfig(response({
      enabled: false,
      whatsappNumber: "919999999999"
    })),
    disabled
  );
});

test("missing response defaults to disabled", () => {
  assert.deepEqual(parseWhatsAppConfig(null), disabled);
});

test("invalid phone number rejected", () => {
  for (const whatsappNumber of [
    "", "123", "abc", "+919999999999",
    "019999999999", "919999999999\n"
  ]) {
    assert.deepEqual(
      parseWhatsAppConfig(response({
        enabled: true,
        whatsappNumber
      })),
      disabled
    );
  }
});

test("failed response cannot enable chat", () => {
  assert.deepEqual(
    parseWhatsAppConfig({
      success: false,
      data: {
        whatsapp: {
          enabled: true,
          whatsappNumber: "919999999999"
        }
      }
    }),
    disabled
  );
});

test("unexpected fields are not exposed", () => {
  const result = parseWhatsAppConfig(response({
    enabled: true,
    whatsappNumber: "919999999999",
    apiKey: "unexpected"
  }));

  assert.deepEqual(Object.keys(result), [
    "enabled",
    "whatsappNumber"
  ]);
});
