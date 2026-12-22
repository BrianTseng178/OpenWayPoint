import test from 'node:test';
import assert from 'node:assert/strict';
import {
 listEvents,subscribeEvent,unsubscribeEvent,createTask,getTask,claimTask,submitTaskResult,failTask,takeDueDeliveries,settleDelivery
} from './mcp-event-registry.mjs';

const owner='owner-a',principal='chat-a';
const secret='whsec_'+Buffer.alloc(32,4).toString('base64');
const callback='https://hooks.openai.com/mcp-events/chat-a';
const params=(name,args,url=callback)=>({name,arguments:args,delivery:{mode:'webhook',url,secret}});
const verify=async({event})=>({accepted:true,challenge:event.challenge});
const blank=()=>({tasks:[],subscriptions:[],eventLog:[],outbox:[],verifiedCallbacks:[]});

test('event catalog publishes task lifecycle filters and payload schemas',()=>{
 assert.deepEqual(listEvents().map(e=>e.name),['task.created','task.completed','task.failed']);
 assert.deepEqual(listEvents()[1].inputSchema.required,['task_id','origin_token']);
});

test('subscription verifies callback, persists identity, refreshes idempotently and unsubscribes',async()=>{
 const state=blank();
 const originTask=createTask(state,{owner,queueId:'main',title:'Subscribe test',brief:'brief',idempotencyKey:'subscribe',now:900});
 const args={task_id:originTask.taskId,origin_token:originTask.originToken};
 const first=await subscribeEvent(state,{owner,principal,params:params('task.completed',args),verifyCallback:verify,now:1000});
 const second=await subscribeEvent(state,{owner,principal,params:params('task.completed',args),verifyCallback:async()=>{throw Error('cache should be reused')},now:2000});
 assert.equal(first.id,second.id);
 assert.equal(state.subscriptions.length,1);
 assert.equal(state.subscriptions[0].expiresAt,2000+30*86400000);
 assert.deepEqual(unsubscribeEvent(state,{owner,principal,params:{name:'task.completed',arguments:args,delivery:{url:callback}}}),{});
 assert.equal(state.subscriptions[0].status,'revoked');
});

test('subscription rejects invalid event filters and unverified callbacks',async()=>{
 const state=blank();
 const task=createTask(state,{owner,queueId:'main',title:'Invalid callback',brief:'brief',idempotencyKey:'invalid-callback'});
 const args={task_id:task.taskId,origin_token:task.originToken};
 await assert.rejects(()=>subscribeEvent(state,{owner,principal,params:params('task.completed',{queue_id:'q'}),verifyCallback:verify}),/Subscription arguments/);
 await assert.rejects(()=>subscribeEvent(state,{owner,principal,params:params('task.completed',args,'http://localhost/callback'),verifyCallback:verify}),/Invalid webhook/);
 await assert.rejects(()=>subscribeEvent(state,{owner,principal,params:params('task.completed',args),verifyCallback:async()=>({accepted:true,challenge:'wrong'})}),/challenge_failed/);
});

test('tasks route to exact filters and replay completion when origin subscribes late',async()=>{
 const state=blank();
 const task=createTask(state,{owner,queueId:'main',title:'Build feature',brief:'Implement a test task',idempotencyKey:'once',now:1000});
 assert.equal(task.status,'queued');
 assert.equal(createTask(state,{owner,queueId:'main',title:'Build feature',brief:'Implement a test task',idempotencyKey:'once',now:1100}).taskId,task.taskId);
 const dotSub=await subscribeEvent(state,{owner,principal:'dot',params:params('task.created',{queue_id:'main','x':'ignored'}),verifyCallback:verify,now:1200}).catch(e=>e);
 // Unknown filters are rejected before subscription storage.
 assert.ok(dotSub instanceof Error);
 const dot=await subscribeEvent(state,{owner,principal:'dot',params:params('task.created',{queue_id:'main'},'https://hooks.openai.com/dot'),verifyCallback:verify,now:1300});
 assert.equal(takeDueDeliveries(state,{now:1300}).filter(d=>d.subscriptionId===dot.id).length,1);
 const claimed=claimTask(state,{owner,taskId:task.taskId,workerId:'dot-worker',now:1400});
 assert.equal(Object.hasOwn(claimed,'originToken'),false);
 submitTaskResult(state,{owner,taskId:task.taskId,workerId:'dot-worker',result:'Completed result',now:1500});
 const origin=await subscribeEvent(state,{owner,principal,params:params('task.completed',{task_id:task.taskId,origin_token:task.originToken}),verifyCallback:verify,now:1600});
 const due=takeDueDeliveries(state,{now:1600}).filter(d=>d.subscriptionId===origin.id);
 assert.equal(due.length,1);
 assert.equal(due[0].event.data.task_id,task.taskId);
 assert.equal(getTask(state,{owner,taskId:task.taskId}).result,'Completed result');
 assert.equal(Object.hasOwn(getTask(state,{owner,taskId:task.taskId}),'originToken'),false);
});

test('task lease prevents competing workers and allows safe expiry reclaim',()=>{
 const state=blank();
 const task=createTask(state,{owner,queueId:'main',title:'Lease test',brief:'brief',idempotencyKey:'lease',now:1000});
 claimTask(state,{owner,taskId:task.taskId,workerId:'worker-a',leaseMs:10000,now:1000});
 assert.throws(()=>claimTask(state,{owner,taskId:task.taskId,workerId:'worker-b',leaseMs:10000,now:2000}),/already claimed/);
 claimTask(state,{owner,taskId:task.taskId,workerId:'worker-b',leaseMs:10000,now:12000});
 assert.equal(getTask(state,{owner,taskId:task.taskId}).claim.workerId,'worker-b');
});

test('completion is idempotent for same worker and failure is terminal',()=>{
 const state=blank();
 const task=createTask(state,{owner,queueId:'main',title:'Result',brief:'brief',idempotencyKey:'result',now:1000});
 claimTask(state,{owner,taskId:task.taskId,workerId:'dot',now:1100});
 submitTaskResult(state,{owner,taskId:task.taskId,workerId:'dot',result:'done',now:1200});
 assert.equal(submitTaskResult(state,{owner,taskId:task.taskId,workerId:'dot',result:'done',now:1300}).status,'completed');
 assert.throws(()=>submitTaskResult(state,{owner,taskId:task.taskId,workerId:'other',result:'done',now:1300}),/different result/);
 const failed=createTask(state,{owner,queueId:'main',title:'Fail',brief:'brief',idempotencyKey:'fail',now:1400});
 claimTask(state,{owner,taskId:failed.taskId,workerId:'dot',now:1500});
 failTask(state,{owner,taskId:failed.taskId,workerId:'dot',error:'failed',now:1600});
 assert.equal(getTask(state,{owner,taskId:failed.taskId}).status,'failed');
});

test('outbox retries transient errors and drops 410/413',async()=>{
 const state=blank();
 const task=createTask(state,{owner,queueId:'main',title:'Outbox',brief:'brief',idempotencyKey:'outbox',now:1000});
 await subscribeEvent(state,{owner,principal:'dot',params:params('task.created',{queue_id:'main'},'https://hooks.openai.com/dot'),verifyCallback:verify,now:1100});
 const delivery=takeDueDeliveries(state,{now:1100})[0];
 assert.equal(settleDelivery(state,{deliveryId:delivery.id,leaseToken:delivery.leaseToken,accepted:false,status:503,now:1200}).retry,true);
 assert.equal(takeDueDeliveries(state,{now:1200}).length,0);
 const retry=takeDueDeliveries(state,{now:3200})[0];
 assert.equal(settleDelivery(state,{deliveryId:retry.id,leaseToken:retry.leaseToken,accepted:false,status:410,now:3300}).terminal,true);
 assert.equal(takeDueDeliveries(state,{now:999999}).length,0);
});


test('successful delivery receipt prevents duplicate replay after refresh',async()=>{
 const state=blank();
 const task=createTask(state,{owner,queueId:'main',title:'Replay guard',brief:'brief',idempotencyKey:'replay',now:1000});
 const args={queue_id:'main'};
 const sub=await subscribeEvent(state,{owner,principal:'dot',params:params('task.created',args,'https://hooks.openai.com/dot'),verifyCallback:verify,now:1100});
 const delivery=takeDueDeliveries(state,{now:1100}).find(d=>d.subscriptionId===sub.id);
 assert.equal(settleDelivery(state,{deliveryId:delivery.id,leaseToken:delivery.leaseToken,accepted:true,status:200,now:1200}).delivered,true);
 await subscribeEvent(state,{owner,principal:'dot',params:params('task.created',args,'https://hooks.openai.com/dot'),verifyCallback:verify,now:1300});
 assert.equal(takeDueDeliveries(state,{now:1300}).filter(d=>d.subscriptionId===sub.id&&d.event.data.task_id===task.taskId).length,0);
});


test('new tasks are queued only for active matching Dot subscriptions',async()=>{
 const state=blank();
 const dot=await subscribeEvent(state,{owner,principal:'dot',params:params('task.created',{queue_id:'primary'},'https://hooks.openai.com/dot-primary'),verifyCallback:verify,now:1000});
 createTask(state,{owner,queueId:'secondary',title:'Other queue',brief:'brief',idempotencyKey:'secondary',now:1100});
 createTask(state,{owner,queueId:'primary',title:'Target queue',brief:'brief',idempotencyKey:'primary',now:1200});
 const due=takeDueDeliveries(state,{now:1200}).filter(d=>d.subscriptionId===dot.id);
 assert.equal(due.length,1);
 assert.equal(due[0].event.data.queue_id,'primary');
});


test('task completion is delivered only to the originating chat subscription',async()=>{
 const state=blank();
 const task=createTask(state,{owner,queueId:'main',title:'Private route',brief:'brief',idempotencyKey:'private-route',now:1000});
 await assert.rejects(()=>subscribeEvent(state,{owner,principal:'chat-b',params:params('task.completed',{task_id:task.taskId,origin_token:'x'.repeat(43)},'https://hooks.openai.com/chat-b'),verifyCallback:verify,now:1050}),/Invalid task origin capability/);
 const chatA=await subscribeEvent(state,{owner,principal:'chat-a',params:params('task.completed',{task_id:task.taskId,origin_token:task.originToken},'https://hooks.openai.com/chat-a'),verifyCallback:verify,now:1100});
 await assert.rejects(()=>subscribeEvent(state,{owner,principal:'chat-b',params:params('task.completed',{task_id:task.taskId,origin_token:task.originToken},'https://hooks.openai.com/chat-b'),verifyCallback:verify,now:1100}),/already bound/);
 claimTask(state,{owner,taskId:task.taskId,workerId:'dot',now:1200});
 submitTaskResult(state,{owner,taskId:task.taskId,workerId:'dot',result:'private result',now:1300});
 assert.equal(takeDueDeliveries(state,{now:1300}).filter(d=>d.subscriptionId===chatA.id).length,1);
 assert.equal(takeDueDeliveries(state,{now:1300}).filter(d=>d.event.data.task_id===task.taskId&&d.subscriptionId!==chatA.id).length,0);
});


test('outbox lease prevents concurrent claims and permits recovery after expiry',async()=>{
 const state=blank();
 createTask(state,{owner,queueId:'main',title:'Lease outbox',brief:'brief',idempotencyKey:'outbox-lease',now:1000});
 await subscribeEvent(state,{owner,principal:'dot',params:params('task.created',{queue_id:'main'},'https://hooks.openai.com/dot-lease'),verifyCallback:verify,now:1100});
 const first=takeDueDeliveries(state,{now:1100})[0];
 assert.ok(first.leaseToken);
 assert.equal(takeDueDeliveries(state,{now:1101}).length,0);
 assert.equal(settleDelivery(state,{deliveryId:first.id,leaseToken:'wrong',accepted:true,status:200,now:1200}).stale,true);
 const recovered=takeDueDeliveries(state,{now:31100})[0];
 assert.notEqual(recovered.leaseToken,first.leaseToken);
 assert.equal(settleDelivery(state,{deliveryId:recovered.id,leaseToken:recovered.leaseToken,accepted:true,status:200,now:31200}).delivered,true);
});
