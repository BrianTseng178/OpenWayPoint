import board from './board.html';
import script from './board.txt';
import adapter from './board-adapter.txt';
import guide from './guide.html';
import {handler,processEventOutbox} from './core.mjs';
import page from './authorize.html';
import {createEventBridge} from './relay-client.mjs';

function validWorkerBase(value,env){
 try{
  const url=new URL(value);
  return url.protocol==='https:'&&/^owp-work-[a-f0-9]{12}\.[a-z0-9-]+\.workers\.dev$/.test(url.host)&&url.hostname.split('.')[0]===env.INSTANCE;
 }catch{return false;}
}

function context(base,env){
 const rpc=async({expected,payload})=>{
  if(expected===undefined){
   const row=await env.DB.prepare('SELECT version,box FROM vault WHERE slot=1').first();
   if(!row)throw Error('Missing database');
   return row;
  }
  const result=await env.DB.prepare('UPDATE vault SET version=version+1,box=? WHERE slot=1 AND version=?').bind(payload,expected).run();
  return result.meta.changes===1;
 };
 return {
  base,board,script,adapter,guide,page,owner:env.OWNER_HASH,
  rpc,until:Number(env.EXPIRES),master:env.DATA_KEY,
  pins:{[env.CODE_HASH]:'chatgpt'},
  eventBridge:createEventBridge(env)
 };
}

export default {
 async fetch(req,env){
  try{
   const url=new URL(req.url);
   if(!validWorkerBase(url.origin,env))return new Response(null,{status:403});
   if(!/^[a-f0-9]{64}$/.test(env.DATA_KEY)||!/^[-_a-zA-Z0-9]{43}$/.test(env.CODE_HASH)||!env.DB)
    return new Response(null,{status:503});
   if(!['POST','GET'].includes(req.method))return new Response(null,{status:405});
   if(req.method==='POST'){
    const n=req.headers.get('content-length');
    if(Number(n)>480000)return new Response(null,{status:413});
    if(req.body){
     const reader=req.body.getReader(),buf=new Uint8Array(480000);
     let i=0;
     while(true){
      const {done,value}=await reader.read();if(done)break;
      if(i+value.length>buf.length){await reader.cancel();return new Response(null,{status:413})}
      buf.set(value,i);i+=value.length;
     }
     req=new Request(req.url,{method:'POST',headers:req.headers,body:buf.slice(0,i)});
    }
   }
   return await handler(context(url.origin,env))(req);
  }catch{return new Response(null,{status:503})}
 },
 async scheduled(controller,env,ctx){
  try{
   if(!env.BASE_URL||!validWorkerBase(env.BASE_URL,env)||!env.DB||!env.DATA_KEY)return;
   const runtime=context(new URL(env.BASE_URL).origin,env);
   if(!runtime.eventBridge)return;
   ctx.waitUntil(processEventOutbox(runtime).catch(()=>null));
  }catch{return;}
 }
};
