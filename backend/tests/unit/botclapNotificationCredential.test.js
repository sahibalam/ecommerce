"use strict";

const test=require("node:test");
const assert=require("node:assert/strict");
const crypto=require("node:crypto");

const {
  bindNotificationSettings
}=require("../../src/services/botclapNotificationCredentialService");

const key="bc_live_"+"a".repeat(24)+"."+"b".repeat(64);

function fixture(){
  return {
    settings:{
      revision:7,
      credential:{encrypted:"mock"}
    },
    env:{
      BOTCLAP_NOTIFICATION_APPROVED_REVISION:"7",
      BOTCLAP_NOTIFICATION_APPROVED_KEY_SHA256:
        crypto.createHash("sha256").update(key).digest("hex")
    }
  };
}

test("Approved credential accepted",async()=>{
  const {settings,env}=fixture();

  assert.equal(
    await bindNotificationSettings(
      settings,env,async()=>key
    ),
    settings
  );
});

test("Rotated credential rejected",async()=>{
  const {settings,env}=fixture();

  assert.equal(
    await bindNotificationSettings(
      settings,env,
      async()=>key.slice(0,-1)+"c"
    ),
    null
  );
});

test("Changed revision rejected",async()=>{
  const {settings,env}=fixture();
  settings.revision=8;

  assert.equal(
    await bindNotificationSettings(
      settings,env,async()=>key
    ),
    null
  );
});

test("Missing approval hash rejected",async()=>{
  const {settings,env}=fixture();

  delete env.BOTCLAP_NOTIFICATION_APPROVED_KEY_SHA256;

  assert.equal(
    await bindNotificationSettings(
      settings,env,async()=>key
    ),
    null
  );
});

test("Decryption failure rejected",async()=>{
  const {settings,env}=fixture();

  assert.equal(
    await bindNotificationSettings(
      settings,env,async()=>{
        throw Error("Mock decrypt failure");
      }
    ),
    null
  );
});

test("Missing settings rejected",async()=>{
  assert.equal(
    await bindNotificationSettings(
      null,{},async()=>key
    ),
    null
  );
});
