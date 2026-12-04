"use strict";
function createUniversalHandler({createHandler,env=process.env}={}) {
  const ownership = require("./botclapTrackingOwnership").createOwnershipHandler({env});
  const handlers = Object.fromEntries(["latest","orders","details"].map(action=>[action,createHandler(action)]));
  return async function universal(req,res) {
    res.set("Cache-Control","no-store");
    const deny=(status,code)=>res.status(status).json({success:false,authorized:false,code});
    if(env.BOTCLAP_TRACKING_UNIVERSAL_ENABLED!=="true") return deny(503,"TRACKING_DISABLED");
    const body=req.body;
    if (body && typeof body === "object" && Object.hasOwn(body,"protocol")) return ownership(req,res);
    if(!body||typeof body!=="object"||Array.isArray(body)||!Object.hasOwn(body,"action")||typeof body.action!=="string"||!Object.hasOwn(handlers,body.action)) return deny(400,"INVALID_REQUEST");
    const {action,...input}=body;
    const original=req.body;
    try { req.body=input; return await handlers[action](req,res); }
    finally { req.body=original; }
  };
}
module.exports={createUniversalHandler};
