"use strict";

const test=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const path=require("node:path");

const root=path.resolve(__dirname,"../..");

const dispatch=fs.readFileSync(
  path.join(root,"src/services/botclapEventDispatchService.js"),
  "utf8"
);

const lookup=fs.readFileSync(
  path.join(root,"src/routes/botclapNotification.routes.js"),
  "utf8"
);

test("V2 alias registration precedes outbound HTTP",()=>{
  const register=dispatch.indexOf(
    "await registerTransportAlias("
  );

  const fetch=dispatch.indexOf(
    "await fetchImpl("
  );

  assert.ok(register>=0);
  assert.ok(fetch>register);
});

test("V2 dispatch validates registered identity",()=>{
  assert.ok(
    dispatch.includes("aliasId !== payload.eventId")
  );
});

test("V2 dispatch rechecks integration settings",()=>{
  assert.ok(
    dispatch.includes("const latest = await loadSettings()")
  );

  assert.ok(
    dispatch.includes("decrypt(latest.credential) !== apiKey")
  );
});

test("indexed lookup replaces bounded candidate scan",()=>{
  assert.ok(
    lookup.includes("}).resolve(input)")
  );

  assert.ok(
    !lookup.includes("LOOKUP_CAPACITY_EXCEEDED")
  );

  assert.ok(
    !lookup.includes(".limit(501)")
  );
});

test("legacy direct lookup remains available",()=>{
  assert.ok(
    lookup.includes(".findById(input.eventId)")
  );
});

test("notification authorization remains in place",()=>{
  assert.ok(
    lookup.includes("tenantAllowed(input, env)")
  );

  assert.ok(
    lookup.includes("eventAllowed(event, latest, input, env)")
  );
});
