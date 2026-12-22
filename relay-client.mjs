import {createHmac} from 'node:crypto';

export function validRelayConfig(env){
 const secret=env?.EGRESS_RELAY_SECRET||env?.VERCEL_AUTOMATION_BYPASS_SECRET;\n if(typeof env?.EGRESS_RELAY_URL!=='string'||typeof secret!=='string'||secret.length<32)return false;
 try{
  const u=new URL(env.EGRESS_RELAY_URL);
  return u.protocol==='https:'&&u.hostname.endsWith('.vercel.app')&&!u.username&&!u.password&&!u.hash&&!u.search&&u.pathname==='/api/mcp-events-egress';
 }catch{return false;}
}

export function createEventBridge(env,{fetchImpl=fetch,now=()=>Date.now()}={}){
 if(!validRelayConfig(env))return null;
 async function relay(payload){
  const body=JSON.stringify(payload);
  if(new TextEncoder().encode(body).byteLength>300*1024)throw new Error('Relay payload too large');
  const timestamp=String(Math.floor(now()/1000));
  const hmacSecret=env.EGRESS_RELAY_SECRET||env.VERCEL_AUTOMATION_BYPASS_SECRET;\n  const signature='v1='+createHmac('sha256',hmacSecret).update(timestamp+'.').update(body).digest('base64');
  const headers={'content-type':'application/json','x-owp-timestamp':timestamp,'x-owp-signature':signature};
  if(typeof env.VERCEL_AUTOMATION_BYPASS_SECRET==='string'&&env.VERCEL_AUTOMATION_BYPASS_SECRET.length>=32)
   headers['x-vercel-protection-bypass']=env.VERCEL_AUTOMATION_BYPASS_SECRET;
  const response=await fetchImpl(env.EGRESS_RELAY_URL,{method:'POST',headers,body,redirect:'error',signal:AbortSignal.timeout(12000)});
  let result={};
  try{result=await response.json();}catch{}
  return {accepted:response.ok&&result.accepted===true,status:response.status,challenge:result.challenge};
 }
 return {
  verifyCallback:payload=>relay({...payload,verification:true}),
  sendCallback:delivery=>relay({
   url:delivery.callbackUrl,
   secret:delivery.secret,
   event:delivery.event,
   eventId:delivery.event.eventId,
   subscriptionId:delivery.subscriptionId,
   verification:false
  })
 };
}
