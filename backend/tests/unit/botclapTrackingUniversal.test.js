"use strict";
const test=require("node:test"),assert=require("node:assert/strict");
const {createUniversalHandler}=require("../../src/services/botclapTrackingUniversal");
function fixture(enabled="true"){
 const calls=[];const handler=createUniversalHandler({env:{BOTCLAP_TRACKING_UNIVERSAL_ENABLED:enabled},createHandler:action=>async(req,res)=>{calls.push({action,body:req.body,authorization:req.get("Authorization")});return res.json({success:true,authorized:true,orders:[]});}});
 return {calls,async run(body){const req={body,get:()=>"synthetic"};const res={code:200,set(){},status(n){this.code=n;return this;},json(v){this.result=v;return this;}};await handler(req,res);assert.equal(req.body,body);return res;}};
}
for(const action of ["latest","orders","details"])test("universal dispatch "+action,async()=>{const f=fixture();const input={integrationId:"a".repeat(24),clientId:"b".repeat(24),wabaId:"12345",phoneNumber:"919876543210",...(action==="details"?{orderId:"c".repeat(24)}:{})};assert.equal((await f.run({action,...input})).code,200);assert.deepEqual(f.calls,[{action,body:input,authorization:"synthetic"}]);});
test("universal disabled by default",async()=>{const f=fixture("false");assert.equal((await f.run({action:"latest"})).code,503);assert.equal(f.calls.length,0);});
test("universal invalid actions rejected",async()=>{const f=fixture();for(const body of [null,[],{}, {action:"constructor"},{action:"__proto__"},{action:"LATEST"},{action:[]}])assert.equal((await f.run(body)).code,400);assert.equal(f.calls.length,0);});
test("universal does not discard unexpected identity fields",async()=>{const f=fixture();await f.run({action:"latest",unexpected:"x"});assert.deepEqual(f.calls[0].body,{unexpected:"x"});});
