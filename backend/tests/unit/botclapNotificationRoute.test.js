"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");

const {
  validSecret,
  validInput,
  tenantAllowed,
  eventAllowed,
  createHandler
} = require("../../src/routes/botclapNotification.routes");

const entityId = "a".repeat(24);
const eventId = crypto.createHash("sha256")
  .update(JSON.stringify([
    "beauty-ecommerce", "v1",
    "order.confirmed", entityId, "initial"
  ])).digest("hex");

const input = {
  integrationId: "b".repeat(24),
  clientId: "c".repeat(24),
  wabaId: "123456789",
  eventId
};

const env = {
  BOTCLAP_NOTIFICATION_INTEGRATION_ID: input.integrationId,
  BOTCLAP_NOTIFICATION_CLIENT_ID: input.clientId,
  BOTCLAP_NOTIFICATION_WABA_ID: input.wabaId,
  BOTCLAP_NOTIFICATION_APPROVED_REVISION: "2"
};

const event = {
  _id: eventId,
  eventType: "order.confirmed",
  entityId,
  occurrence: "initial",
  status: "accepted",
  occurredAt: new Date(Date.now()-1000),
  integrationRevision: 2
};

const settings = {
  enabled: true,
  connectionStatus: "connected",
  revision: 2,
  orderConfirmationEnabled: true,
  credential: {}
};

test("valid shared secret required", () => {
  const secret = "a".repeat(64);
  assert.equal(validSecret("Bearer "+secret, secret), true);
  assert.equal(validSecret("Bearer wrong", secret), false);
  assert.equal(validSecret("", undefined), false);
});

test("strict request validation", () => {
  assert.equal(validInput(input), true);
  assert.equal(validInput({...input, phone:"123"}), false);
  assert.equal(validInput({...input,eventId:"bad"}), false);
  assert.equal(validInput(null), false);
});

test("cross tenant lookup denied", () => {
  assert.equal(tenantAllowed(input, env), true);
  assert.equal(tenantAllowed({
    ...input, wabaId:"999999999"
  }, env), false);
});

test("accepted current event is eligible", () => {
  assert.equal(eventAllowed(
    event, settings, input, env
  ), true);
});

test("unaccepted or stale event denied", () => {
  for (const status of ["pending","processing","failed"]) {
    assert.equal(eventAllowed(
      {...event,status}, settings,input,env
    ), false);
  }

  assert.equal(eventAllowed({
    ...event,
    occurredAt:new Date(Date.now()-90000000)
  },settings,input,env), false);
});

test("changed revision and disabled feature denied", () => {
  assert.equal(eventAllowed(
    event,{...settings,revision:3},input,env
  ),false);

  assert.equal(eventAllowed(
    event,{...settings,orderConfirmationEnabled:false},
    input,env
  ),false);
});

test("tampered event identity denied", () => {
  assert.equal(eventAllowed(
    {...event,entityId:"d".repeat(24)},
    settings,input,env
  ),false);
});

test("disabled handler does not access database", async () => {
  let status;
  let body;

  const handler = createHandler({env:{}});

  await handler({}, {
    set(){},
    status(n){status=n;return this;},
    json(v){body=v;return this;}
  });

  assert.equal(status,503);
  assert.equal(body.authorized,false);
});
