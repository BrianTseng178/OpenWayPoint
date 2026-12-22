import test from 'node:test';
import assert from 'node:assert/strict';
import {handler,hash,processEventOutbox} from './core.mjs';

const secret='whsec_'+Buffer.alloc(32,8).toString('base64');
function makeHarness(){
 const tokenA='A'.repeat(43),tokenDot='D'.repeat(43),tokenB='B'.repeat(43);
 let version=1;
 let data={grants:{
  [hash(tokenA)]:{kind:'access',family:'family-chat-a',lifecycle:true,exp:Date.now()+3600000},
  [hash(tokenDot)]:{kind:'access',family:'family-dot',lifecycle:true,exp:Date.now()+3600000},
  [hash(tokenB)]:{kind:'access',family:'family-chat-b',lifecycle:true,exp:Date.now()+3600000}
 },topics:[],used:[]};
 const db={
  async read(){return {version,data:structuredClone(data)};},
  async write(expected,next){if(expected!==version)return false;data=structuredClone(next);version++;return true;}
 };
 const sent=[];
 const eventBridge={
  async verifyCallback({event}){return {accepted:true,challenge:event.challenge};},
  async sendCallback(delivery){sent.push(structuredClone(delivery));return {accepted:true,status:200};}
 };
 const c={base:'https://owp.example',owner:'owner-hash',until:Number.MAX_SAFE_INTEGER,board:'<html><!-- HUB_NAV --></html>',adapter:'',guide:'',script:'',page:'',pins:{},eventBridge};
 const serve=handler(c,db);
 async function rpc(token,method,params={}){
  const response=await serve(new Request('https://owp.example/mcp',{method:'POST',headers:{authorization:'Bearer '+token,'content-type':'application/json'},body:JSON.stringify({jsonrpc:'2.0',id:1,method,params})}));
  return response.json();
 }
 return {tokenA,tokenDot,tokenB,db,c,sent,rpc,getData:()=>structuredClone(data)};
}

test('authenticated MCP endpoint advertises events and exposes task tools only when relay is configured',async()=>{
 const h=makeHarness();
 const initialized=await h.rpc(h.tokenA,'initialize',{protocolVersion:'2025-11-25'});
 assert.deepEqual(initialized.result.capabilities.events,{});
 const listed=await h.rpc(h.tokenA,'events/list');
 assert.deepEqual(listed.result.events.map(e=>e.name),['task.created','task.completed','task.failed']);
 const tools=await h.rpc(h.tokenA,'tools/list');
 assert.ok(tools.result.tools.some(t=>t.name==='create_task'));
});

test('task created in one chat is claimed by Dot and completion returns only to its bound chat',async()=>{
 const h=makeHarness();
 const dotSub=await h.rpc(h.tokenDot,'events/subscribe',{name:'task.created',arguments:{queue_id:'main'},delivery:{mode:'webhook',url:'https://hooks.openai.com/dot',secret}});
 assert.ok(dotSub.result.id);
 const created=await h.rpc(h.tokenA,'tools/call',{name:'create_task',arguments:{queue_id:'main',title:'Prepare report',brief:'Create a concise synthetic report and validate it.',idempotency_key:'chat-a-task-001'}});
 const task=JSON.parse(created.result.content[0].text);
 assert.equal(task.status,'queued');
 assert.equal(task.originToken.length,43);
 const originSub=await h.rpc(h.tokenA,'events/subscribe',{name:'task.completed',arguments:{task_id:task.taskId,origin_token:task.originToken},delivery:{mode:'webhook',url:'https://hooks.openai.com/chat-a',secret}});
 assert.ok(originSub.result.id);
 const createdDelivery=await processEventOutbox(h.c,h.db);
 assert.equal(createdDelivery.delivered,1);
 assert.equal(h.sent[0].subscriptionId,dotSub.result.id);
 assert.equal(h.sent[0].event.name,'task.created');
 const read=await h.rpc(h.tokenDot,'tools/call',{name:'get_task',arguments:{task_id:task.taskId}});
 assert.equal(JSON.parse(read.result.content[0].text).brief,'Create a concise synthetic report and validate it.');
 const claimed=await h.rpc(h.tokenDot,'tools/call',{name:'claim_task',arguments:{task_id:task.taskId}});
 assert.equal(JSON.parse(claimed.result.content[0].text).status,'running');
 const submitted=await h.rpc(h.tokenDot,'tools/call',{name:'submit_task_result',arguments:{task_id:task.taskId,result:'Validated synthetic result.'}});
 assert.equal(JSON.parse(submitted.result.content[0].text).status,'completed');
 const outbox= h.getData().outbox;
 assert.equal(outbox.length,1);
 assert.equal(outbox[0].subscriptionId,originSub.result.id);
 assert.equal(outbox[0].event.name,'task.completed');
 const completionDelivery=await processEventOutbox(h.c,h.db);
 assert.equal(completionDelivery.delivered,1);
 assert.equal(h.sent[1].callbackUrl,'https://hooks.openai.com/chat-a');
 assert.equal(h.sent[1].event.data.task_id,task.taskId);
 const result=await h.rpc(h.tokenA,'tools/call',{name:'get_task_result',arguments:{task_id:task.taskId}});
 assert.equal(JSON.parse(result.result.content[0].text).result,'Validated synthetic result.');
});

test('a second chat cannot subscribe to another chat task, even with the task ID and origin token',async()=>{
 const h=makeHarness();
 const created=await h.rpc(h.tokenA,'tools/call',{name:'create_task',arguments:{queue_id:'main',title:'Private task',brief:'private',idempotency_key:'chat-a-private-001'}});
 const task=JSON.parse(created.result.content[0].text);
 await h.rpc(h.tokenA,'events/subscribe',{name:'task.completed',arguments:{task_id:task.taskId,origin_token:task.originToken},delivery:{mode:'webhook',url:'https://hooks.openai.com/chat-a',secret}});
 const denied=await h.rpc(h.tokenB,'events/subscribe',{name:'task.completed',arguments:{task_id:task.taskId,origin_token:task.originToken},delivery:{mode:'webhook',url:'https://hooks.openai.com/chat-b',secret}});
 assert.equal(denied.error.code,-32602);
 assert.equal(h.getData().subscriptions.filter(s=>s.name==='task.completed').length,1);
});

test('without an egress bridge, MCP Events are not advertised and task tools are hidden',async()=>{
 const h=makeHarness();
 h.c.eventBridge=null;
 const serve=handler(h.c,h.db);
 const request=async(method,params={})=>(await serve(new Request('https://owp.example/mcp',{method:'POST',headers:{authorization:'Bearer '+h.tokenA,'content-type':'application/json'},body:JSON.stringify({jsonrpc:'2.0',id:1,method,params})}))).json();
 const initialized=await request('initialize',{protocolVersion:'2025-11-25'});
 assert.equal(Object.hasOwn(initialized.result.capabilities,'events'),false);
 const tools=await request('tools/list');
 assert.equal(tools.result.tools.some(t=>t.name==='create_task'),false);
});
