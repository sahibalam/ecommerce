"use strict";
const test=require('node:test'),assert=require('node:assert/strict');
const {createChallenge,verifyProof}=require('../../src/services/ecommerceEndpointVerificationService');
const {createUniversalHandler}=require('../../src/services/botclapTrackingUniversal');
const now=Date.now(),secret='a'.repeat(64);
const context={integrationKeyId:'b'.repeat(24),botclapClientId:'c'.repeat(24),wabaId:'12345',phoneNumberId:'23456',purpose:'tracking',endpoint:'https://api.example.com/api/v1/integrations/botclap/tracking/universal'};
const env={BOTCLAP_TRACKING_UNIVERSAL_ENABLED:'true',BOTCLAP_TRACKING_OWNERSHIP_ENABLED:'true',BOTCLAP_TRACKING_INTEGRATION_ID:context.integrationKeyId,BOTCLAP_TRACKING_CLIENT_ID:context.botclapClientId,BOTCLAP_TRACKING_WABA_ID:context.wabaId,BOTCLAP_TRACKING_PHONE_NUMBER_ID:context.phoneNumberId,BOTCLAP_TRACKING_OWNERSHIP_ENDPOINT:context.endpoint,BOTCLAP_TRACKING_SHARED_SECRET:secret};
async function run(body,overrides={},authorization){const handler=createUniversalHandler({env:{...env,...overrides},createHandler:()=>()=>{throw Error('Tracking handler must not run');}});const res={code:200,set(){},status(n){this.code=n;return this;},json(v){this.body=v;return this;}};await handler({body,get:()=>authorization},res);return res;}
test('real protocol round trip through universal adapter',async()=>{const c=createChallenge(context,now);const r=await run(c);assert.equal(r.code,200);assert.equal(verifyProof(c,r.body,context,secret,Date.now()),true);assert.equal(JSON.stringify(r.body).includes(secret),false);assert.deepEqual(Object.keys(r.body).sort(),['nonce','protocol','signature']);});
test('ownership disabled by default',async()=>assert.equal((await run(createChallenge(context,now),{BOTCLAP_TRACKING_OWNERSHIP_ENABLED:undefined})).code,503));
test('universal disabled blocks proof',async()=>assert.equal((await run(createChallenge(context,now),{BOTCLAP_TRACKING_UNIVERSAL_ENABLED:undefined})).code,503));
test('cross tenant and endpoint rejected',async()=>{for(const [k,v] of Object.entries({integrationKeyId:'d'.repeat(24),botclapClientId:'d'.repeat(24),wabaId:'99999',phoneNumberId:'99999',endpoint:'https://other.example.com/verify',purpose:'notifications'})){assert.equal((await run(createChallenge({...context,[k]:v},now))).code,403);}});
test('expired challenge rejected',async()=>assert.notEqual((await run(createChallenge(context,now-180000))).code,200));
test('malformed challenge rejected',async()=>assert.notEqual((await run({...createChallenge(context,now),nonce:'invalid'})).code,200));
test('missing shared secret rejected',async()=>assert.equal((await run(createChallenge(context,now),{BOTCLAP_TRACKING_SHARED_SECRET:undefined})).code,503));
test('verification rejects authorization header',async()=>assert.equal((await run(createChallenge(context,now),{},'Bearer synthetic')).code,400));
