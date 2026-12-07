"use strict";
const {PROTOCOL,createProof}=require('./ecommerceEndpointVerificationService');
const {validateEndpoint}=require('./ecommerceEndpointSecurityService');
function createOwnershipHandler({env=process.env,now=Date.now}={}){
 return function ownership(req,res){
  res.set('Cache-Control','no-store');
  const deny=(status)=>res.status(status).json({success:false,authorized:false});
  if(env.BOTCLAP_NOTIFICATION_LOOKUP_ENABLED!=='true'||env.BOTCLAP_NOTIFICATION_OWNERSHIP_ENABLED!=='true')return deny(503);
  try{
   const c=req.body;
   if(!c||typeof c!=='object'||Array.isArray(c)||req.get('Authorization')!==undefined)return deny(400);
   const context={integrationKeyId:env.BOTCLAP_NOTIFICATION_INTEGRATION_ID,botclapClientId:env.BOTCLAP_NOTIFICATION_CLIENT_ID,wabaId:env.BOTCLAP_NOTIFICATION_WABA_ID,phoneNumberId:env.BOTCLAP_NOTIFICATION_PHONE_NUMBER_ID,purpose:'notifications',endpoint:env.BOTCLAP_NOTIFICATION_OWNERSHIP_ENDPOINT};
   if(!/^[a-f0-9]{24}$/.test(context.integrationKeyId||'')||!/^[a-f0-9]{24}$/.test(context.botclapClientId||'')||!/^\d{5,30}$/.test(context.wabaId||'')||!/^\d{5,30}$/.test(context.phoneNumberId||'')||validateEndpoint(context.endpoint).url!==context.endpoint)return deny(503);
   if(c.protocol!==PROTOCOL||!Object.keys(context).every(k=>Object.hasOwn(c,k)&&c[k]===context[k]))return deny(403);
   const secret=env.BOTCLAP_NOTIFICATION_SHARED_SECRET;
   if(!/^[a-f0-9]{64}$/.test(secret||''))return deny(503);
   const proof=createProof(c,context,secret,now());
   if(!proof||proof.protocol!==PROTOCOL||proof.nonce!==c.nonce||typeof proof.signature!=='string'||!/^[a-f0-9]{64}$/.test(proof.signature))return deny(400);
   return res.json({protocol:proof.protocol,nonce:proof.nonce,signature:proof.signature});
  }catch{return deny(400);}
 };
}
module.exports={createOwnershipHandler};
