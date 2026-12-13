const express = require('express');
const mongoose = require('mongoose');
const crypto = require('node:crypto');
const {z} = require('zod');
const {PutObjectCommand,GetObjectCommand,HeadObjectCommand,DeleteObjectCommand} = require('@aws-sdk/client-s3');
const {getSignedUrl} = require('@aws-sdk/s3-request-presigner');
const {getStorageConfig,getS3Client} = require('../config/storage');
const storage = require('../services/storageService');
const {processImage} = require('../services/imageProcessingService');
const admin = express.Router(), storefront = express.Router();
const hex = z.string().regex(/^[a-f0-9]{24}$/);
const key = z.string().regex(/^branding\/banners\/[a-f0-9]{24}\/[a-f0-9]{24}\.webp$/);
const banner = z.object({id:hex,title:z.string().trim().min(1).max(100),altText:z.string().trim().min(1).max(200),desktopKey:key,mobileKey:z.union([key,z.literal('')]),link:z.string().regex(/^\/(?:products(?:\/[\w-]+)?|(?:categories|collections)\/[\w-]+)$/),active:z.boolean()}).strict().refine(b=>[b.desktopKey,b.mobileKey].every(k=>!k||k.startsWith(`branding/banners/${b.id}/`)));
const input = z.object({revision:z.number().int().nonnegative(),interval:z.number().int().min(3).max(15),banners:z.array(banner).max(10)}).strict().refine(s=>new Set(s.banners.map(b=>b.id)).size===s.banners.length);
const upload = z.object({bannerId:hex,contentType:z.enum(['image/jpeg','image/png','image/webp']),size:z.number().int().min(1).max(5242880)}).strict();
const Settings=mongoose.model('HomepageBannerSettings',new mongoose.Schema({_id:String,revision:Number,interval:Number,banners:[mongoose.Schema.Types.Mixed],retiredKeys:{type:[String],default:[]}},{collection:'homepage_banner_settings',versionKey:false,autoIndex:false,autoCreate:false}));
const Sessions=mongoose.model('HomepageBannerUpload',new mongoose.Schema({_id:String,owner:String,bannerId:String,contentType:String,size:Number,expiresAt:Date,used:Boolean},{collection:'homepage_banner_uploads',versionKey:false,autoIndex:false,autoCreate:false}));
const random=()=>crypto.randomBytes(12).toString('hex');
const pending=id=>`uploads/pending/${id}/${id}`;
const ctx=()=>{const c=getStorageConfig();return {c,client:getS3Client()};};
async function url(k){key.parse(k);const {c,client}=ctx();return getSignedUrl(client,new GetObjectCommand({Bucket:c.bucket,Key:k,ExpectedBucketOwner:c.accountId}),{expiresIn:c.previewExpirySeconds});}
async function read(){return await Settings.findById('homepage').lean()||{revision:0,interval:5,banners:[]};}
async function output(s,pub){return {interval:s.interval,...(!pub?{revision:s.revision}:{}),banners:await Promise.all(s.banners.filter(b=>!pub||b.active).map(async b=>({...(!pub?b:{id:b.id,title:b.title,altText:b.altText,link:b.link}),desktopUrl:await url(b.desktopKey),mobileUrl:b.mobileKey?await url(b.mobileKey):''})))};}
const wrap=fn=>async(req,res)=>{res.set('Cache-Control','no-store');try{await fn(req,res);}catch(e){console.error('Banner operation',e.name,e.code||'');res.status(e.name==='ZodError'?400:e.code===11000?409:503).json({success:false,message:'Banner operation failed. Check input or reload.'});}};
const ok=(res,data)=>res.json({success:true,data});
admin.use(require('../middlewares/requireAdminOrigin'),require('../middlewares/requireDatabase'),require('../middlewares/requireAdminAuth'));
admin.use((req,res,next)=>req.admin?.role==='owner'&&req.admin?.id?next():res.status(403).json({success:false}));
admin.get('/',wrap(async(req,res)=>ok(res,await output(await read(),false))));
admin.post('/upload-request',wrap(async(req,res)=>{const b=upload.parse(req.body),id=random();const permission=await storage.createUploadPermission({pendingKey:pending(id),contentType:b.contentType,declaredSize:b.size});await Sessions.create({_id:id,owner:String(req.admin.id),...b,expiresAt:new Date(Date.now()+900000),used:false});ok(res,{uploadId:id,...permission});}));
admin.post('/confirm-upload',wrap(async(req,res)=>{const {uploadId}=z.object({uploadId:hex}).strict().parse(req.body);const s=await Sessions.findOneAndUpdate({_id:uploadId,owner:String(req.admin.id),used:false,expiresAt:{$gt:new Date()}},{$set:{used:true}},{new:true}).lean();if(!s)return res.status(409).json({success:false,message:'Upload expired or already used'});const {buffer}=await storage.downloadPendingImage({pendingKey:pending(uploadId),contentType:s.contentType,declaredSize:s.size});const {c,client}=ctx();const image=await processImage(buffer,s.contentType,c.maxImageBytes);const k=`branding/banners/${s.bannerId}/${uploadId}.webp`;await client.send(new PutObjectCommand({Bucket:c.bucket,Key:k,Body:image.buffer,ContentType:'image/webp',ServerSideEncryption:'AES256',ExpectedBucketOwner:c.accountId,IfNoneMatch:'*'}));ok(res,{key:k,url:await url(k)});}));
admin.put('/',wrap(async(req,res)=>{const s=input.parse(req.body),previous=await read();if(previous.revision!==s.revision)return res.status(409).json({success:false,message:'Reload before saving'});const keys=[...new Set(s.banners.flatMap(b=>[b.desktopKey,b.mobileKey]).filter(Boolean))];const retired=new Set(previous.retiredKeys||[]);if(keys.some(k=>retired.has(k)))return res.status(409).json({success:false,message:'Removed image cannot be reused. Upload a new image.'});const removed=[...new Set(previous.banners.flatMap(b=>[b.desktopKey,b.mobileKey]).filter(k=>k&&!keys.includes(k)))];if(retired.size+removed.length>5000)return res.status(409).json({success:false,message:'Image retirement limit reached. Contact support.'});if(keys.length){const {c,client}=ctx();await Promise.all(keys.map(async k=>{const h=await client.send(new HeadObjectCommand({Bucket:c.bucket,Key:k,ExpectedBucketOwner:c.accountId}));if(h.ContentType!=='image/webp'||h.ServerSideEncryption!=='AES256'||!h.ContentLength||h.ContentLength>c.maxImageBytes)throw Error('Invalid image');}));}const updated=await Settings.findOneAndUpdate({_id:'homepage',revision:s.revision},{$set:{interval:s.interval,banners:s.banners},$inc:{revision:1},$addToSet:{retiredKeys:{$each:removed}}},{new:true,upsert:s.revision===0,setDefaultsOnInsert:false}).lean();if(!updated)return res.status(409).json({success:false,message:'Reload before saving'});const result=await output(updated,false);let cleanupPending=0; if(removed.length){const {c,client}=ctx();await Promise.all(removed.map(async k=>{try{key.parse(k);await client.send(new DeleteObjectCommand({Bucket:c.bucket,Key:k,ExpectedBucketOwner:c.accountId}),{abortSignal:AbortSignal.timeout(3000)});}catch(e){cleanupPending++;console.error('Banner cleanup',e.name);}}));}ok(res,{...result,cleanupPending});}));
storefront.use(require('../middlewares/requireDatabase'));
storefront.get('/',wrap(async(req,res)=>ok(res,await output(await read(),true))));
module.exports={admin,storefront};
