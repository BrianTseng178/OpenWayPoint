import test from 'node:test';
import assert from 'node:assert/strict';
import {createEventBridge,validRelayConfig} from './relay-client.mjs';

const env={EGRESS_RELAY_URL:'https://owp-gate0.vercel.app/api/mcp-events-egress',EGRESS_RELAY_SECRET:'relay-secret-with-at-least-32-characters',VERCEL_AUTOMATION_BYPASS_SECRET:'bypass-secret-with-at-least-32-characters'};

test('relay config requires HTTPS Vercel endpoint and strong shared secret',()=>{
 assert.equal(validRelayConfig(env),true);
 assert.equal(validRelayConfig({...env,EGRESS_RELAY_URL:'http://owp-gate0.vercel.app/api/mcp-events-egress'}),false);
 assert.equal(validRelayConfig({...env,EGRESS_RELAY_URL:'https://attacker.example/api/mcp-events-egress'}),false);
 assert.equal(validRelayConfig({...env,EGRESS_RELAY_SECRET:'short'}),false);
});

test('event bridge signs relay requests and includes Vercel protection bypass header',async()=>{
 let request;
 const bridge=createEventBridge(env,{now:()=>1234000,fetchImpl:async(url,options)=>{
  request={url,options};
  return new Response(JSON.stringify({accepted:true,challenge:'challenge-123'}),{status:200,headers:{'content-type':'application/json'}});
 }});
 const result=await bridge.verifyCallback({url:'https://hooks.openai.com/callback',secret:'whsec_'+Buffer.alloc(32,1).toString('base64'),event:{type:'verification',challenge:'challenge-123'},eventId:'msg_verification_1',subscriptionId:'sub_1'});
 assert.deepEqual(result,{accepted:true,status:200,challenge:'challenge-123'});
 assert.equal(request.options.headers['x-vercel-protection-bypass'],env.VERCEL_AUTOMATION_BYPASS_SECRET);
 assert.equal(request.options.headers['x-owp-timestamp'],'1234');
 assert.match(request.options.headers['x-owp-signature'],/^v1=/);
 assert.equal(request.options.redirect,'error');
});

test('event bridge sends stored callback and subscription identity without changing event payload',async()=>{
 let request;
 const bridge=createEventBridge(env,{fetchImpl:async(url,options)=>{
  request={url,options};return new Response(JSON.stringify({accepted:true,status:200}),{status:200});
 }});
 const event={eventId:'evt_1',name:'task.completed',timestamp:new Date().toISOString(),data:{task_id:'task_1',status:'completed'},cursor:null};
 const result=await bridge.sendCallback({callbackUrl:'https://hooks.openai.com/callback',secret:'whsec_'+Buffer.alloc(32,2).toString('base64'),event,subscriptionId:'sub_1'});
 const body=JSON.parse(request.options.body);
 assert.equal(result.accepted,true);
 assert.equal(body.url,'https://hooks.openai.com/callback');
 assert.equal(body.event.eventId,'evt_1');
 assert.equal(body.subscriptionId,'sub_1');
 assert.equal(body.verification,false);
});


test('Vercel bypass secret can serve as the single QA relay credential',async()=>{
 const fallback={EGRESS_RELAY_URL:env.EGRESS_RELAY_URL,VERCEL_AUTOMATION_BYPASS_SECRET:env.VERCEL_AUTOMATION_BYPASS_SECRET};
 assert.equal(validRelayConfig(fallback),true);
 let request;
 const bridge=createEventBridge(fallback,{now:()=>1234000,fetchImpl:async(url,options)=>{
  request=options;return new Response(JSON.stringify({accepted:true}),{status:200});
 }});
 await bridge.sendCallback({callbackUrl:'https://hooks.openai.com/callback',secret:'whsec_'+Buffer.alloc(32,3).toString('base64'),event:{eventId:'evt_2'},subscriptionId:'sub_2'});
 assert.equal(request.headers['x-vercel-protection-bypass'],env.VERCEL_AUTOMATION_BYPASS_SECRET);
 assert.match(request.headers['x-owp-signature'],/^v1=/);
});
