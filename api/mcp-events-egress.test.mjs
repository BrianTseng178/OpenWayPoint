import test from 'node:test';
import assert from 'node:assert/strict';
import {Readable} from 'node:stream';
import {createHmac} from 'node:crypto';
import handler from './mcp-events-egress.mjs';

function response(){
 return {
  statusCode:0,headers:{},body:'',
  setHeader(k,v){this.headers[k]=v;},
  end(value=''){this.body+=value;}
 };
}
function request(raw,signature){
 const req=Readable.from([Buffer.from(raw)]);
 req.method='POST';
 req.headers={'x-owp-timestamp':String(Math.floor(Date.now()/1000)),'x-owp-signature':signature};
 return req;
}

test('egress relay rejects invalid signatures before attempting callback delivery',async()=>{
 process.env.EGRESS_RELAY_SECRET='test-relay-secret-with-at-least-32-bytes';
 const raw=JSON.stringify({url:'https://hooks.openai.com/callback',secret:'whsec_'+Buffer.alloc(32,1).toString('base64'),event:{type:'verification',challenge:'test-challenge'},eventId:'evt_1',subscriptionId:'sub_1',verification:true});
 const res=response();
 await handler(request(raw,'v1=invalid'),res);
 assert.equal(res.statusCode,401);
 assert.deepEqual(JSON.parse(res.body),{error:'invalid_signature'});
});

test('egress relay authenticates timestamped raw-body signatures before validating payload',async()=>{
 process.env.EGRESS_RELAY_SECRET='test-relay-secret-with-at-least-32-bytes';
 const timestamp=String(Math.floor(Date.now()/1000));
 const raw=JSON.stringify({url:'http://localhost/callback',secret:'whsec_'+Buffer.alloc(32,1).toString('base64'),event:{type:'verification',challenge:'test-challenge'},eventId:'evt_2',subscriptionId:'sub_1',verification:true});
 const signature='v1='+createHmac('sha256',process.env.EGRESS_RELAY_SECRET).update(timestamp+'.').update(raw).digest('base64');
 const req=request(raw,signature);
 req.headers['x-owp-timestamp']=timestamp;
 const res=response();
 await handler(req,res);
 assert.equal(res.statusCode,400);
 assert.deepEqual(JSON.parse(res.body),{error:'callback_delivery_failed'});
});

test('egress relay rejects stale timestamps',async()=>{
 process.env.EGRESS_RELAY_SECRET='test-relay-secret-with-at-least-32-bytes';
 const raw='{}';
 const res=response();
 const req=request(raw,'v1=anything');
 req.headers['x-owp-timestamp']='1000000000';
 await handler(req,res);
 assert.equal(res.statusCode,401);
 assert.deepEqual(JSON.parse(res.body),{error:'invalid_timestamp'});
});


test('egress health endpoint reports configuration state without revealing secrets',async()=>{
 process.env.VERCEL_AUTOMATION_BYPASS_SECRET='health-secret-with-at-least-32-characters';
 const res=response();
 const req=Readable.from([]);
 req.method='GET';req.headers={};
 await handler(req,res);
 assert.equal(res.statusCode,200);
 assert.deepEqual(JSON.parse(res.body),{ok:true,relaySecretConfigured:true});
 assert.equal(res.body.includes(process.env.VERCEL_AUTOMATION_BYPASS_SECRET),false);
});
