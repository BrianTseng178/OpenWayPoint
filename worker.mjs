import board from './board.html';
import script from './board.txt';
import adapter from './board-adapter.txt';
import guide from './guide.html';
import {handler} from './core.mjs';
import page from './authorize.html';
export default {
 async fetch(req,env){
  try{
   const url=new URL(req.url);
   if(url.protocol!=='https:'||!/^owp-work-[a-f0-9]{12}\.[a-z0-9-]+\.workers\.dev$/.test(url.host)||url.hostname.split('.')[0]!==env.INSTANCE)
    return new Response(null,{status:403});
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
   const rpc=async({expected,payload})=>{
    if(expected===undefined){
     const row=await env.DB.prepare('SELECT version,box FROM vault WHERE slot=1').first();
     if(!row)throw Error('Missing database');
     return row;
    }
    const result=await env.DB.prepare('UPDATE vault SET version=version+1,box=? WHERE slot=1 AND version=?').bind(payload,expected).run();
    return result.meta.changes===1;
   };
   return await handler({base:url.origin,board,script,adapter,guide,owner:env.OWNER_HASH,page,rpc,until:Number(env.EXPIRES),master:env.DATA_KEY,pins:{[env.CODE_HASH]:'chatgpt'}})(req);
  }catch{return new Response(null,{status:503})}
 }
};
