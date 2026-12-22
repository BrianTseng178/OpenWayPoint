import {randomBytes,createHash} from 'node:crypto';
import {
 taskEvents,subscriptionIdentity,validateCallbackUrl,validateWebhookSecret,
 verificationEnvelope,newChallenge
} from './events.mjs';

const nowIso = now => new Date(now).toISOString();
const MAX_TASKS=100;
const MAX_EVENTS=1000;
const MAX_OUTBOX=2000;
const MAX_TASK_TEXT=32*1024;
const MAX_RESULT=48*1024;
const SUBSCRIPTION_TTL=30*24*60*60*1000;
const CALLBACK_CACHE_TTL=24*60*60*1000;

const fail=(code,message)=>{throw Object.assign(new Error(message),{code})};
const object=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const boundedString=(v,max)=>typeof v==='string'&&v.trim().length>0&&Buffer.byteLength(v,'utf8')<=max;

function safeTask(task,includeOrigin=false){const copy=structuredClone(task);delete copy.originTokenHash;if(!includeOrigin)delete copy.originToken;return copy;}
function ensureState(state){
 if(!object(state))fail('invalid_state','State must be an object');
 state.tasks??=[];
 state.subscriptions??=[];
 state.eventLog??=[];
 state.outbox??=[];
 state.verifiedCallbacks??=[];
 state.deliveryReceipts??=[];
 for(const key of ['tasks','subscriptions','eventLog','outbox','verifiedCallbacks','deliveryReceipts'])if(!Array.isArray(state[key]))fail('invalid_state','Invalid persisted state: '+key);
 return state;
}
function definition(name){return taskEvents.find(e=>e.name===name)}
function validateArguments(event,args){
 if(!object(args))fail('invalid_params','Subscription arguments must be an object');
 const schema=event.inputSchema,allowed=Object.keys(schema.properties);
 if(Object.keys(args).some(k=>!allowed.includes(k))||schema.required.some(k=>!Object.hasOwn(args,k)))fail('invalid_params','Subscription arguments do not match event schema');
 for(const [key,value] of Object.entries(args)){
  const rule=schema.properties[key];
  if(typeof value!=='string'||value.length<rule.minLength||value.length>rule.maxLength)fail('invalid_params','Invalid subscription filter: '+key);
 }
 return structuredClone(args);
}
function matches(event,args){
 return Object.entries(args).filter(([key])=>key!=='origin_token').every(([key,value])=>event.data?.[key]===value);
}
function eventId(){return 'evt_'+randomBytes(18).toString('base64url')}
function taskId(){return 'task_'+randomBytes(18).toString('base64url')}
function subscriptionFor(state,{owner,name,args,targetSubscriptionId,now=Date.now()}){
 return state.subscriptions.filter(s=>s.owner===owner&&(!targetSubscriptionId||s.id===targetSubscriptionId)&&s.name===name&&s.status==='active'&&s.expiresAt>now&&matches({data:args},s.arguments));
}
function appendEvent(state,{owner,targetSubscriptionId,name,data,occurredAt=Date.now()}){
 const event={eventId:eventId(),name,timestamp:nowIso(occurredAt),data:structuredClone(data),cursor:null};
 state.eventLog.push({owner,targetSubscriptionId:targetSubscriptionId??null,event});
 if(state.eventLog.length>MAX_EVENTS)state.eventLog.splice(0,state.eventLog.length-MAX_EVENTS);
 for(const sub of subscriptionFor(state,{owner,name,args:data,targetSubscriptionId,now:occurredAt})){
  if(state.outbox.length>=MAX_OUTBOX)fail('capacity','Event outbox is full');
  state.outbox.push({id:randomBytes(16).toString('hex'),subscriptionId:sub.id,callbackUrl:sub.callbackUrl,secret:sub.secret,event,attempts:0,nextAttemptAt:occurredAt,status:'pending'});
 }
 return event;
}

export function listEvents(){return taskEvents.map(({name,description,delivery,inputSchema,payloadSchema})=>({name,description,delivery,inputSchema,payloadSchema}))}

export async function subscribeEvent(state,{owner,principal,params,verifyCallback,now=Date.now()}){
 ensureState(state);
 if(!boundedString(owner,256)||!boundedString(principal,256))fail('unauthorized','Missing subscription principal');
 const name=params?.name,event=definition(name);
 if(!event)fail('invalid_params','Unknown event');
 const args=validateArguments(event,params.arguments);
 const delivery=params.delivery;
 if(delivery?.mode!=='webhook'||!validateCallbackUrl(delivery.url)||!validateWebhookSecret(delivery.secret))fail('invalid_params','Invalid webhook delivery configuration');
 if(typeof verifyCallback!=='function')fail('callback_unavailable','Callback verification is unavailable');
 const id=subscriptionIdentity({principal,callbackUrl:delivery.url,name,arguments:args});
 let boundTask=null;
 if(name==='task.completed'||name==='task.failed'){
  boundTask=state.tasks.find(t=>t.owner===owner&&t.taskId===args.task_id);
  if(!boundTask)fail('not_found','Task not found for this completion subscription');
  if(typeof args.origin_token!=='string'||createHash('sha256').update(args.origin_token).digest('hex')!==boundTask.originTokenHash)fail('unauthorized','Invalid task origin capability');
  if(boundTask.originSubscriptionId&&boundTask.originSubscriptionId!==id)fail('conflict','This task is already bound to another originating conversation');
 }
 const cacheKey=principal+'\n'+delivery.url;
 const cached=state.verifiedCallbacks.find(v=>v.key===cacheKey&&v.expiresAt>now);
 if(!cached){
  const challenge=newChallenge();
  let verified;
  try{verified=await verifyCallback({url:delivery.url,secret:delivery.secret,event:verificationEnvelope(challenge),eventId:'msg_verification_'+randomBytes(12).toString('hex'),subscriptionId:id});}
  catch{fail('callback_error','CallbackEndpointError: timeout_or_transport_error')}
  if(!verified?.accepted||verified.challenge!==challenge)fail('callback_error','CallbackEndpointError: challenge_failed');
  state.verifiedCallbacks=state.verifiedCallbacks.filter(v=>v.key!==cacheKey);
  state.verifiedCallbacks.push({key:cacheKey,expiresAt:now+CALLBACK_CACHE_TTL});
 }
 const expiresAt=now+SUBSCRIPTION_TTL;
 const existing=state.subscriptions.find(s=>s.id===id);
 const subscription={id,owner,principal,name,arguments:args,callbackUrl:delivery.url,secret:delivery.secret,status:'active',createdAt:existing?.createdAt??now,expiresAt,updatedAt:now};
 if(existing)Object.assign(existing,subscription);else state.subscriptions.push(subscription);
 if(boundTask)boundTask.originSubscriptionId=id;
 // Replay matching retained events so a task that completed before the chat subscribed is not lost.
 for(const record of state.eventLog){
  if(record.owner!==owner||(record.targetSubscriptionId&&record.targetSubscriptionId!==id)||record.event.name!==name||!matches(record.event,args))continue;
  if(boundTask&&!record.targetSubscriptionId)record.targetSubscriptionId=id;
  if(state.deliveryReceipts.some(r=>r.subscriptionId===id&&r.eventId===record.event.eventId))continue;
  if(state.outbox.some(o=>o.subscriptionId===id&&o.event.eventId===record.event.eventId))continue;
  if(state.outbox.length>=MAX_OUTBOX)fail('capacity','Event outbox is full');
  state.outbox.push({id:randomBytes(16).toString('hex'),subscriptionId:id,callbackUrl:delivery.url,secret:delivery.secret,event:record.event,attempts:0,nextAttemptAt:now,status:'pending'});
 }
 return {id,refreshBefore:nowIso(expiresAt),cursor:null,truncated:false};
}

export function unsubscribeEvent(state,{owner,principal,params}){
 ensureState(state);
 const event=definition(params?.name);
 if(!event)fail('invalid_params','Unknown event');
 const args=validateArguments(event,params.arguments);
 const url=params?.delivery?.url;
 if(typeof url!=='string'||!validateCallbackUrl(url))fail('invalid_params','Invalid callback URL');
 const id=subscriptionIdentity({principal,callbackUrl:url,name:event.name,arguments:args});
 const sub=state.subscriptions.find(s=>s.id===id&&s.owner===owner);
 if(sub)sub.status='revoked';
 state.outbox=state.outbox.filter(o=>o.subscriptionId!==id);
 return {};
}

export function createTask(state,{owner,queueId,title,brief,idempotencyKey,now=Date.now()}){
 ensureState(state);
 if(!boundedString(owner,256)||!boundedString(queueId,128)||!boundedString(title,160)||!boundedString(brief,MAX_TASK_TEXT)||!boundedString(idempotencyKey,128))fail('invalid_params','Invalid task fields');
 const prior=state.tasks.find(t=>t.owner===owner&&t.idempotencyKey===idempotencyKey);
 if(prior)return safeTask(prior,true);
 if(state.tasks.filter(t=>t.owner===owner&&t.status!=='completed'&&t.status!=='failed').length>=MAX_TASKS)fail('capacity','Too many active tasks');
 const originToken=randomBytes(32).toString('base64url');
 const task={taskId:taskId(),owner,queueId,title:title.trim(),brief:brief.trim(),idempotencyKey,originToken,originTokenHash:createHash('sha256').update(originToken).digest('hex'),status:'queued',createdAt:now,updatedAt:now,claim:null,result:null,error:null};
 state.tasks.push(task);
 appendEvent(state,{owner,name:'task.created',data:{task_id:task.taskId,queue_id:queueId,summary:title.trim()},occurredAt:now});
 return safeTask(task,true);
}

export function getTask(state,{owner,taskId:id}){
 ensureState(state);
 const task=state.tasks.find(t=>t.owner===owner&&t.taskId===id);
 if(!task)fail('not_found','Task not found');
 return safeTask(task);
}

export function claimTask(state,{owner,taskId:id,workerId,leaseMs=120000,now=Date.now()}){
 ensureState(state);
 if(!boundedString(workerId,128)||!Number.isSafeInteger(leaseMs)||leaseMs<10000||leaseMs>600000)fail('invalid_params','Invalid task claim');
 const task=state.tasks.find(t=>t.owner===owner&&t.taskId===id);
 if(!task)fail('not_found','Task not found');
 if(task.status==='completed'||task.status==='failed')return safeTask(task);
 if(task.status==='running'&&task.claim?.expiresAt>now&&task.claim.workerId!==workerId)fail('conflict','Task is already claimed');
 task.status='running';task.claim={workerId,expiresAt:now+leaseMs};task.updatedAt=now;
 return safeTask(task);
}

export function submitTaskResult(state,{owner,taskId:id,workerId,result,now=Date.now()}){
 ensureState(state);
 if(!boundedString(workerId,128)||!boundedString(result,MAX_RESULT))fail('invalid_params','Invalid task result');
 const task=state.tasks.find(t=>t.owner===owner&&t.taskId===id);
 if(!task)fail('not_found','Task not found');
 if(task.status==='completed'){
  if(task.claim?.workerId===workerId&&task.result===result)return safeTask(task);
  fail('conflict','Task already completed with a different result');
 }
 if(task.status!=='running'||task.claim?.workerId!==workerId||task.claim.expiresAt<=now)fail('conflict','Worker does not hold a valid task lease');
 task.status='completed';task.result=result;task.updatedAt=now;task.completedAt=now;
 appendEvent(state,{owner,targetSubscriptionId:task.originSubscriptionId,name:'task.completed',data:{task_id:id,status:'completed'},occurredAt:now});
 return safeTask(task);
}

export function failTask(state,{owner,taskId:id,workerId,error,now=Date.now()}){
 ensureState(state);
 if(!boundedString(workerId,128)||!boundedString(error,2000))fail('invalid_params','Invalid task failure');
 const task=state.tasks.find(t=>t.owner===owner&&t.taskId===id);
 if(!task)fail('not_found','Task not found');
 if(task.status==='completed'||task.status==='failed')return safeTask(task);
 if(task.status!=='running'||task.claim?.workerId!==workerId||task.claim.expiresAt<=now)fail('conflict','Worker does not hold a valid task lease');
 task.status='failed';task.error=error;task.updatedAt=now;task.completedAt=now;
 appendEvent(state,{owner,targetSubscriptionId:task.originSubscriptionId,name:'task.failed',data:{task_id:id,status:'failed'},occurredAt:now});
 return safeTask(task);
}

export function takeDueDeliveries(state,{now=Date.now(),limit=20,leaseMs=30000}={}){
 ensureState(state);
 if(!Number.isSafeInteger(limit)||limit<1||limit>100||!Number.isSafeInteger(leaseMs)||leaseMs<10000||leaseMs>120000)fail('invalid_params','Invalid outbox claim parameters');
 const active=new Set(state.subscriptions.filter(s=>s.status==='active'&&s.expiresAt>now).map(s=>s.id));
 state.outbox=state.outbox.filter(o=>active.has(o.subscriptionId));
 const due=state.outbox.filter(o=>o.status==='pending'&&o.nextAttemptAt<=now&&(!o.leaseUntil||o.leaseUntil<=now)).slice(0,limit);
 for(const item of due){item.leaseToken=randomBytes(16).toString('hex');item.leaseUntil=now+leaseMs;}
 return due.map(item=>structuredClone(item));
}

export function settleDelivery(state,{deliveryId,leaseToken,accepted,status,now=Date.now()}){
 ensureState(state);
 const item=state.outbox.find(o=>o.id===deliveryId);
 if(!item)return {missing:true};
 if(!leaseToken||item.leaseToken!==leaseToken||item.leaseUntil<=now)return {stale:true};
 delete item.leaseToken;delete item.leaseUntil;
 if(accepted){state.deliveryReceipts??=[];state.deliveryReceipts.push({subscriptionId:item.subscriptionId,eventId:item.event.eventId,deliveredAt:now});if(state.deliveryReceipts.length>MAX_EVENTS*2)state.deliveryReceipts.splice(0,state.deliveryReceipts.length-MAX_EVENTS*2);state.outbox=state.outbox.filter(o=>o.id!==deliveryId);return {delivered:true};}
 if(status===410||status===413){state.outbox=state.outbox.filter(o=>o.id!==deliveryId);return {terminal:true,status};}
 item.attempts++;
 if(item.attempts>=8){item.status='dead';item.lastStatus=status;return {dead:true};}
 item.nextAttemptAt=now+Math.min(60*60*1000,1000*2**item.attempts);
 item.lastStatus=status??0;
 return {retry:true,attempts:item.attempts,nextAttemptAt:item.nextAttemptAt};
}
