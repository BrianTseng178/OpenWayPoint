import test from 'node:test';
import assert from 'node:assert/strict';
import {createHmac} from 'node:crypto';
import {
 canonicalJson,taskEvents,validateWebhookSecret,subscriptionIdentity,
 validateCallbackUrl,verificationEnvelope,signWebhook,verifyChallengeResponse,newChallenge
} from './events.mjs';

test('event catalog exposes task routing events with narrow filters',()=>{
 assert.deepEqual(taskEvents.map(x=>x.name),['task.created','task.completed','task.failed']);
 assert.deepEqual(taskEvents[1].inputSchema.required,['task_id','origin_token']);
 assert.deepEqual(taskEvents[0].inputSchema.required,['queue_id']);
});

test('canonical JSON is stable across object key order',()=>{
 assert.equal(canonicalJson({b:2,a:{y:1,x:0}}),canonicalJson({a:{x:0,y:1},b:2}));
});

test('subscription identity is deterministic and changes with origin or filter',()=>{
 const base={principal:'owner-a',callbackUrl:'https://hooks.openai.com/callback',name:'task.completed',arguments:{task_id:'task-a'}};
 assert.equal(subscriptionIdentity(base),subscriptionIdentity({...base,arguments:{task_id:'task-a'}}));
 assert.notEqual(subscriptionIdentity(base),subscriptionIdentity({...base,principal:'owner-b'}));
 assert.notEqual(subscriptionIdentity(base),subscriptionIdentity({...base,arguments:{task_id:'task-b'}}));
});

test('webhook secret accepts only whsec base64 keys of 24 to 64 bytes',()=>{
 const good='whsec_'+Buffer.alloc(32,7).toString('base64');
 assert.equal(validateWebhookSecret(good),true);
 assert.equal(validateWebhookSecret('whsec_YWJj'),false);
 assert.equal(validateWebhookSecret('bad'),false);
});

test('callback URL rejects non-HTTPS, credentials, fragments and local/IP targets',()=>{
 for(const url of ['http://hooks.openai.com/x','https://user:pass@hooks.openai.com/x','https://hooks.openai.com/x#frag','https://127.0.0.1/x','https://localhost/x','https://host.local/x'])assert.equal(validateCallbackUrl(url),false,url);
 assert.equal(validateCallbackUrl('https://hooks.openai.com/mcp-events/abc'),true);
});

test('verification envelope uses protocol control type',()=>{
 assert.deepEqual(verificationEnvelope('a'.repeat(24)),{type:'verification',challenge:'a'.repeat(24)});
 assert.throws(()=>verificationEnvelope('short'));
});

test('webhook signature matches Standard Webhooks v1 format',()=>{
 const secret='whsec_'+Buffer.alloc(32,9).toString('base64');
 const event={eventId:'evt_1',name:'task.completed',timestamp:'2026-12-22T00:00:00Z',data:{task_id:'task_1',status:'completed'},cursor:null};
 const signed=signWebhook({secret,eventId:'evt_1',subscriptionId:'sub_1',event,timestamp:123});
 const expected=createHmac('sha256',Buffer.alloc(32,9)).update('evt_1.123.'+signed.body,'utf8').digest('base64');
 assert.equal(signed.headers['webhook-signature'],'v1,'+expected);
 assert.equal(signed.headers['X-MCP-Subscription-Id'],'sub_1');
});

test('challenge response comparison is exact and constant-time for equal lengths',()=>{
 assert.equal(verifyChallengeResponse('challenge','challenge'),true);
 assert.equal(verifyChallengeResponse('challenge','different'),false);
 assert.equal(verifyChallengeResponse('challenge','short'),false);
 assert.equal(newChallenge().length>=32,true);
});
