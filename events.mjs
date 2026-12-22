import {createHash, createHmac, randomBytes, timingSafeEqual} from 'node:crypto';

const canonical = value => {
 if(value===null||typeof value!=='object')return JSON.stringify(value);
 if(Array.isArray(value))return '['+value.map(canonical).join(',')+']';
 return '{'+Object.keys(value).sort().map(k=>JSON.stringify(k)+':'+canonical(value[k])).join(',')+'}';
};
const sha256 = value => createHash('sha256').update(value).digest('hex');
const b64url = value => Buffer.from(value).toString('base64url');

export const taskEvents = Object.freeze([
 {
  name:'task.created',
  description:'A new task is ready for the connected Dot worker. Retrieve the full task with get_task using task_id.',
  delivery:['webhook'],
  inputSchema:{type:'object',properties:{queue_id:{type:'string',minLength:1,maxLength:128}},required:['queue_id'],additionalProperties:false},
  payloadSchema:{type:'object',properties:{task_id:{type:'string'},queue_id:{type:'string'},summary:{type:'string'}},required:['task_id','queue_id','summary'],additionalProperties:false}
 },
 {
  name:'task.completed',
  description:'Subscribe to the task created in this conversation. Requires the one-time origin_token returned by create_task; retrieve the completed result with get_task_result.',
  delivery:['webhook'],
  inputSchema:{type:'object',properties:{task_id:{type:'string',minLength:1,maxLength:128},origin_token:{type:'string',minLength:43,maxLength:43}},required:['task_id','origin_token'],additionalProperties:false},
  payloadSchema:{type:'object',properties:{task_id:{type:'string'},status:{type:'string',enum:['completed']}},required:['task_id','status'],additionalProperties:false}
 },
 {
  name:'task.failed',
  description:'Subscribe to failure of the task created in this conversation. Requires the one-time origin_token returned by create_task; retrieve failure details with get_task.',
  delivery:['webhook'],
  inputSchema:{type:'object',properties:{task_id:{type:'string',minLength:1,maxLength:128},origin_token:{type:'string',minLength:43,maxLength:43}},required:['task_id','origin_token'],additionalProperties:false},
  payloadSchema:{type:'object',properties:{task_id:{type:'string'},status:{type:'string',enum:['failed']}},required:['task_id','status'],additionalProperties:false}
 }
]);

export function canonicalJson(value){ return canonical(value); }

export function validateWebhookSecret(secret){
 if(typeof secret!=='string'||!secret.startsWith('whsec_'))return false;
 try {
  const key=Buffer.from(secret.slice(6),'base64');
  return key.length>=24&&key.length<=64&&key.toString('base64').replace(/=+$/,'')===secret.slice(6).replace(/=+$/,'');
 } catch { return false; }
}

export function subscriptionIdentity({principal,callbackUrl,name,arguments:args}){
 if(!principal||!callbackUrl||!name||!args||typeof args!=='object'||Array.isArray(args))throw new TypeError('Invalid subscription identity');
 return 'sub_'+sha256([principal,callbackUrl,name,canonical(args)].join('\n')).slice(0,48);
}

export function validateCallbackUrl(value){
 let u;
 try { u=new URL(value); } catch { return false; }
 if(u.protocol!=='https:'||!u.hostname||u.username||u.password||u.hash)return false;
 const host=u.hostname.toLowerCase();
 if(host==='localhost'||host.endsWith('.localhost')||host.endsWith('.local'))return false;
 if(/^\d{1,3}(?:\.\d{1,3}){3}$/.test(host)||host.includes(':'))return false;
 return true;
}

export function verificationEnvelope(challenge){
 if(typeof challenge!=='string'||challenge.length<16||challenge.length>256)throw new TypeError('Invalid challenge');
 return {type:'verification',challenge};
}

export function signWebhook({secret,eventId,subscriptionId,event,timestamp=Math.floor(Date.now()/1000)}){
 if(!validateWebhookSecret(secret))throw new TypeError('Invalid webhook secret');
 if(typeof eventId!=='string'||!eventId||typeof subscriptionId!=='string'||!subscriptionId)throw new TypeError('Invalid webhook identity');
 const body=JSON.stringify(event);
 if(Buffer.byteLength(body,'utf8')>256*1024)throw new RangeError('Event payload exceeds 256 KiB');
 const key=Buffer.from(secret.slice(6),'base64');
 const signature=createHmac('sha256',key).update(eventId+'.'+timestamp+'.'+body,'utf8').digest('base64');
 return {
  body,
  headers:{
   'Content-Type':'application/json',
   'webhook-id':eventId,
   'webhook-timestamp':String(timestamp),
   'webhook-signature':'v1,'+signature,
   'X-MCP-Subscription-Id':subscriptionId
  }
 };
}

export function verifyChallengeResponse(expected,actual){
 if(typeof expected!=='string'||typeof actual!=='string')return false;
 const a=Buffer.from(expected,'utf8'),b=Buffer.from(actual,'utf8');
 return a.length===b.length&&timingSafeEqual(a,b);
}

export function newChallenge(){ return b64url(randomBytes(24)); }
