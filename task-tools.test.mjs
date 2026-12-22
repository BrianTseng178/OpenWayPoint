import test from 'node:test';
import assert from 'node:assert/strict';
import {taskTools,callTask} from './task-tools.mjs';

const owner='owner-a',workerId='dot-worker';
const state=()=>({tasks:[],subscriptions:[],eventLog:[],outbox:[],verifiedCallbacks:[],deliveryReceipts:[]});
const call=(s,name,args)=>callTask(s,{name,arguments:args},{owner,workerId});

test('task tools expose bounded schemas and no destructive operations',()=>{
 assert.deepEqual(taskTools.map(t=>t.name),['create_task','get_task','claim_task','submit_task_result','fail_task','get_task_result']);
 assert.equal(taskTools.some(t=>t.annotations.destructiveHint),false);
});

test('create task returns origin capability but read/claim/result tools never expose it',()=>{
 const s=state();
 const created=JSON.parse(call(s,'create_task',{queue_id:'main',title:'Test',brief:'Do the work',idempotency_key:'unique-key'}).content[0].text);
 assert.equal(created.status,'queued');
 assert.equal(created.originToken.length,43);
 const read=JSON.parse(call(s,'get_task',{task_id:created.taskId}).content[0].text);
 assert.equal(Object.hasOwn(read,'originToken'),false);
 const claimed=JSON.parse(call(s,'claim_task',{task_id:created.taskId}).content[0].text);
 assert.equal(claimed.status,'running');
 assert.equal(Object.hasOwn(claimed,'originToken'),false);
 const submitted=JSON.parse(call(s,'submit_task_result',{task_id:created.taskId,result:'done'}).content[0].text);
 assert.equal(submitted.status,'completed');
 assert.equal(Object.hasOwn(submitted,'originToken'),false);
 const result=JSON.parse(call(s,'get_task_result',{task_id:created.taskId}).content[0].text);
 assert.equal(result.result,'done');
});

test('task tool rejects malformed arguments and a worker cannot complete an unclaimed task',()=>{
 const s=state();
 assert.equal(call(s,'create_task',{queue_id:'main',title:'Test',brief:'Do it',idempotency_key:'key',extra:'x'}).isError,true);
 const created=JSON.parse(call(s,'create_task',{queue_id:'main',title:'Test',brief:'Do it',idempotency_key:'key'}).content[0].text);
 assert.equal(call(s,'submit_task_result',{task_id:created.taskId,result:'done'}).isError,true);
});

test('task creation retry returns same id and origin capability',()=>{
 const s=state(),args={queue_id:'main',title:'Test',brief:'Do it',idempotency_key:'same-key'};
 const a=JSON.parse(call(s,'create_task',args).content[0].text);
 const b=JSON.parse(call(s,'create_task',args).content[0].text);
 assert.equal(a.taskId,b.taskId);
 assert.equal(a.originToken,b.originToken);
});
