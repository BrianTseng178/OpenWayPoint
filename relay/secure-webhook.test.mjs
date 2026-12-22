import test from 'node:test';
import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import {isPublicAddress,validateCallbackTarget,sendSignedCallback} from './secure-webhook.mjs';

test('public address classifier rejects private, reserved and non-global addresses',()=>{
 for(const ip of ['10.0.0.1','127.0.0.1','169.254.1.1','172.16.0.1','192.168.1.1','100.64.0.1','198.18.0.1','224.0.0.1','240.0.0.1','::1','fc00::1','fe80::1','2001:db8::1'])assert.equal(isPublicAddress(ip),false,ip);
 for(const ip of ['1.1.1.1','8.8.8.8','2606:4700:4700::1111'])assert.equal(isPublicAddress(ip),true,ip);
});

test('callback target restricts scheme, host form and port',()=>{
 assert.equal(validateCallbackTarget('https://hooks.openai.com/callback'),true);
 for(const url of ['http://hooks.openai.com/callback','https://127.0.0.1/callback','https://hooks.openai.com:8443/callback','https://user@hooks.openai.com/callback','https://hooks.openai.com/callback#x'])assert.equal(validateCallbackTarget(url),false,url);
});

test('delivery refuses DNS answers containing a private address',async()=>{
 await assert.rejects(()=>sendSignedCallback({
  url:'https://hooks.openai.com/callback',secret:'whsec_'+Buffer.alloc(32,1).toString('base64'),
  event:{eventId:'evt',name:'task.completed',timestamp:new Date().toISOString(),data:{task_id:'t',status:'completed'},cursor:null},
  eventId:'evt',subscriptionId:'sub',
  lookup:async()=>[{address:'203.0.113.10',family:4}]
 }));
});

test('delivery pins validated public DNS records and verifies callback challenge',async()=>{
 let seen;
 const secret='whsec_'+Buffer.alloc(32,2).toString('base64');
 const result=await sendSignedCallback({
  url:'https://hooks.openai.com/callback',secret,event:{type:'verification',challenge:'challenge-value'},
  eventId:'msg_verification_1',subscriptionId:'sub_1',verification:true,
  lookup:async()=>[{address:'1.1.1.1',family:4}],
  request:(url,options,callback)=>{
   seen={url,options};
   const req=new EventEmitter();
   req.setTimeout=()=>{};
   req.end=()=>{
    const res=new EventEmitter();res.statusCode=200;
    queueMicrotask(()=>{
     callback(res);
     res.emit('data',Buffer.from(JSON.stringify({challenge:'challenge-value'})));
     res.emit('end');
    });
   };
   return req;
  }
 });
 assert.deepEqual(result,{accepted:true,status:200,challenge:'challenge-value'});
 assert.equal(seen.options.servername,'hooks.openai.com');
 assert.equal(seen.options.agent,false);
 await new Promise((resolve,reject)=>seen.options.lookup('hooks.openai.com',{},(err,address,family)=>{
  if(err)return reject(err);
  try{assert.equal(address,'1.1.1.1');assert.equal(family,4);resolve();}catch(e){reject(e);}
 }));
});

test('delivery rejects a mismatched verification challenge',async()=>{
 await assert.rejects(()=>sendSignedCallback({
  url:'https://hooks.openai.com/callback',secret:'whsec_'+Buffer.alloc(32,2).toString('base64'),
  event:{type:'verification',challenge:'expected-challenge'},
  eventId:'msg_verification_2',subscriptionId:'sub_1',verification:true,
  lookup:async()=>[{address:'1.1.1.1',family:4}],
  request:(url,options,callback)=>{
   const req=new EventEmitter();req.setTimeout=()=>{};
   req.end=()=>{
    const res=new EventEmitter();res.statusCode=200;
    queueMicrotask(()=>{callback(res);res.emit('data',Buffer.from(JSON.stringify({challenge:'wrong'})));res.emit('end');});
   };
   return req;
  }
 }),/challenge verification failed/);
});
