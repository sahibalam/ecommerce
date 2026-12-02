"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const {getOwnerAuthorization, sameOwnerAuthorization} = require("../../src/services/botclapTrackingOwnerAuthorization");
const key = "bc_live_" + "a".repeat(24) + "." + "b".repeat(64);
const auth = {enabled:true, revision:1, authorizedAt:new Date(1000), authorizedBy:"a".repeat(24), revokedAt:null, integrationId:"b".repeat(24), clientId:"c".repeat(24), wabaId:"123456789", credentialFingerprint:crypto.createHash("sha256").update(key).digest("hex")};
const settings = {enabled:true, connectionStatus:"connected", credential:{}, revision:1, orderTrackingAuthorization:auth};
const read = (overrides={}) => getOwnerAuthorization({...settings, orderTrackingAuthorization:{...auth,...overrides}}, {decrypt:()=>key, now:2000});
test("owner tenant snapshot is bound and frozen",()=>{const a=read();assert.ok(a);assert.equal(a.wabaId,auth.wabaId);assert.ok(Object.isFrozen(a));assert.ok(sameOwnerAuthorization(a,read()));});
for(const field of ["integrationId","clientId","wabaId"]) {
 test("missing tenant field denied: "+field,()=>assert.equal(read({[field]:undefined}),null));
 test("changed tenant snapshot denied: "+field,()=>assert.equal(sameOwnerAuthorization(read(),read({[field]:field==="wabaId"?"987654321":"d".repeat(24)})),false));
}
test("revocation denied",()=>assert.equal(read({revokedAt:new Date(1500)}),null));
test("credential mismatch denied",()=>assert.equal(read({credentialFingerprint:"0".repeat(64)}),null));
