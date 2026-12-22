import {createHmac,timingSafeEqual} from 'node:crypto';
import {sendSignedCallback} from '../relay/secure-webhook.mjs';

export const config={api:{bodyParser:false}};

async function readRaw(req,max=300*1024){
 const chunks=[];let size=0;
 for await(const chunk of req){
  size+=chunk.length;
  if(size>max)throw Object.assign(new Error('Payload too large'),{status:413});
  chunks.push(Buffer.from(chunk));
 }
 return Buffer.concat(chunks);
}
function json(res,status,body){
 res.statusCode=status;
 res.setHeader('content-type','application/json; charset=utf-8');
 res.setHeader('cache-control','no-store');
 res.end(JSON.stringify(body));
}
function safeEqual(a,b){
 const x=Buffer.from(a||''),y=Buffer.from(b||'');
 return x.length===y.length&&timingSafeEqual(x,y);
}
export default async function handler(req,res){
 const relaySecret=process.env.EGRESS_RELAY_SECRET||process.env.VERCEL_AUTOMATION_BYPASS_SECRET;
 if(req.method==='GET')return json(res,200,{ok:true,relaySecretConfigured:typeof relaySecret==='string'&&relaySecret.length>=32});
 if(req.method!=='POST')return json(res,405,{error:'method_not_allowed'});
 if(typeof relaySecret!=='string'||relaySecret.length<32)return json(res,503,{error:'relay_not_configured'});
 try{
  const raw=await readRaw(req);
  const timestamp=req.headers['x-owp-timestamp'];
  const signature=req.headers['x-owp-signature'];
  if(typeof timestamp!=='string'||!/^[0-9]{10}$/.test(timestamp)||Math.abs(Date.now()/1000-Number(timestamp))>60)return json(res,401,{error:'invalid_timestamp'});
  const expected='v1='+createHmac('sha256',relaySecret).update(timestamp+'.').update(raw).digest('base64');
  if(!safeEqual(expected,signature))return json(res,401,{error:'invalid_signature'});
  const payload=JSON.parse(raw.toString('utf8'));
  const {url,secret,event,eventId,subscriptionId,verification}=payload;
  if(typeof url!=='string'||typeof secret!=='string'||!event||typeof event!=='object'||typeof eventId!=='string'||typeof subscriptionId!=='string')return json(res,400,{error:'invalid_payload'});
  const result=await sendSignedCallback({url,secret,event,eventId,subscriptionId,verification:verification===true});
  return json(res,result.accepted?200:(result.status===410||result.status===413?result.status:502),result);
 }catch(error){
  const status=error.status||(/challenge verification|Callback URL|DNS|redirect|secret/i.test(error.message)?400:502);
  return json(res,status,{error:status===413?'payload_too_large':'callback_delivery_failed'});
 }
}
