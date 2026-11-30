const test = require("node:test");
const assert = require("node:assert/strict");
const {createOrderEventHooks} = require("../../src/services/botclapOrderEventHooks");
const order = {_id:"a".repeat(24),paymentStatus:"paid",status:"delivered",confirmedAt:new Date(0),shipment:{shippedAt:new Date(1),deliveredAt:new Date(2)}};
test("order event hooks default to no work when disabled", async()=>{const h=createOrderEventHooks({enabled:()=>false,loadSettings:()=>{throw Error("unexpected read")}});assert.deepEqual(await h.record(order,["order.confirmed"]),[]);});
test("four order events contain references only",async()=>{const calls=[];const h=createOrderEventHooks({enabled:()=>true,loadSettings:async()=>({enabled:true,connectionStatus:"connected",revision:1}),enqueue:async(input)=>{calls.push(input);return {queued:true}}});await h.record(order,["order.confirmed","payment.confirmed","order.shipped","order.delivered"]);assert.equal(calls.length,4);for(const x of calls){assert.deepEqual(Object.keys(x).sort(),["entityId","eventType","integrationRevision","occurredAt","occurrence"].sort());}await h.record({...order,status:"cancelled"},["order.confirmed"]);assert.equal(calls.length,4);});
