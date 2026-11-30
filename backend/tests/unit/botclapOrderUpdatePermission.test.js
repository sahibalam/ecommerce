const test = require("node:test");
const assert = require("node:assert/strict");
const {copyOrderUpdatePermission: copy} = require("../../src/services/botclapOrderUpdatePermission");
test("legacy, missing and false permission denied", () => {
 for (const value of [undefined, null, {}, {allowed:false}, {allowed:"true"}]) assert.equal(copy(value).allowed,false);
});
test("explicit audited permission preserved", () => {
 const value={allowed:true,recordedAt:new Date(Date.now()-1000),policyVersion:"v1"};
 assert.deepEqual(copy(value),value);
});
test("invalid audit denied", () => {
 for(const value of [{allowed:true,policyVersion:"v1"},{allowed:true,recordedAt:new Date(Date.now()+60000),policyVersion:"v1"},{allowed:true,recordedAt:new Date(),policyVersion:"v2"}]) assert.equal(copy(value).allowed,false);
});
