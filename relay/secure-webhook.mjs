import dns from 'node:dns/promises';
import https from 'node:https';
import net from 'node:net';
import {signWebhook,validateWebhookSecret,validateCallbackUrl,verifyChallengeResponse} from '../events.mjs';

const ipv4Number = address => address.split('.').reduce((n,part)=>(n*256)+Number(part),0);
const inV4 = (ip,base,bits) => {
 const shift=32-bits;
 return (ipv4Number(ip)>>>shift)===(ipv4Number(base)>>>shift);
};
function ipv6Number(address){
 let input=address.toLowerCase().split('%')[0];
 if(input.includes('.'))return null;
 const halves=input.split('::');
 if(halves.length>2)return null;
 const left=halves[0]?halves[0].split(':'):[];
 const right=halves.length===2&&halves[1]?halves[1].split(':'):[];
 const fill=8-left.length-right.length;
 if((halves.length===1&&fill!==0)||(halves.length===2&&fill<1))return null;
 const groups=[...left,...Array(fill).fill('0'),...right];
 if(groups.length!==8||groups.some(x=>! /^[0-9a-f]{1,4}$/.test(x)))return null;
 return groups.reduce((n,x)=>(n<<16n)+BigInt('0x'+x),0n);
}
export function isPublicAddress(address){
 const family=net.isIP(address);
 if(family===4){
  const ranges=[
   ['0.0.0.0',8],['10.0.0.0',8],['100.64.0.0',10],['127.0.0.0',8],
   ['169.254.0.0',16],['172.16.0.0',12],['192.0.0.0',24],['192.0.2.0',24],
   ['192.88.99.0',24],['192.168.0.0',16],['198.18.0.0',15],['198.51.100.0',24],
   ['203.0.113.0',24],['224.0.0.0',4],['240.0.0.0',4]
  ];
  return !ranges.some(([base,bits])=>inV4(address,base,bits));
 }
 if(family===6){
  const n=ipv6Number(address);
  if(n===null)return false;
  const global=(n>>125n)===1n; // 2000::/3
  const blocked=[
   ['2001:db8::',32],['2001::',23],['2002::',16],['3fff::',20]
  ];
  const prefix=(base,bits)=>{
   const b=ipv6Number(base);
   return b!==null&&(n>>BigInt(128-bits))===(b>>BigInt(128-bits));
  };
  return global&&!blocked.some(([base,bits])=>prefix(base,bits));
 }
 return false;
}

export function validateCallbackTarget(value){
 if(!validateCallbackUrl(value))return false;
 const u=new URL(value);
 return !u.port||u.port==='443';
}

async function resolvePublic(hostname){
 const records=await dns.lookup(hostname,{all:true,verbatim:true});
 if(!records.length||records.some(r=>!isPublicAddress(r.address)))throw new Error('Callback hostname resolves to a non-public or unsupported address');
 return records;
}

function pinnedLookup(records){
 return (_hostname,options,callback)=>{
  const all=typeof options==='object'&&options?.all===true;
  if(all)callback(null,records);
  else callback(null,records[0].address,records[0].family);
 };
}

export async function sendSignedCallback({url,secret,event,eventId,subscriptionId,verification=false,lookup=resolvePublic,request=https.request}){
 if(!validateCallbackTarget(url))throw new Error('Callback URL must be HTTPS on port 443 without credentials, fragments, or IP literals');
 if(!validateWebhookSecret(secret))throw new Error('Invalid webhook signing secret');
 const target=new URL(url);
 const records=await lookup(target.hostname);
 if(!Array.isArray(records)||!records.length||records.some(r=>!isPublicAddress(r.address)))throw new Error('Callback DNS did not resolve exclusively to public addresses');
 const signed=signWebhook({secret,eventId,subscriptionId,event});
 const response=await new Promise((resolve,reject)=>{
  const req=request(target,{
   method:'POST',headers:signed.headers,lookup:pinnedLookup(records),servername:target.hostname,
   agent:false,autoSelectFamily:false
  },res=>{
   const chunks=[];let size=0;
   res.on('data',chunk=>{
    size+=chunk.length;
    if(size>8192){res.destroy(new Error('Callback response exceeded 8 KiB'));return;}
    chunks.push(chunk);
   });
   res.on('end',()=>resolve({status:res.statusCode||0,body:Buffer.concat(chunks).toString('utf8')}));
   res.on('error',reject);
  });
  req.setTimeout(10000,()=>req.destroy(new Error('Callback request timed out')));
  req.on('error',reject);
  req.end(signed.body);
 });
 if(response.status>=300&&response.status<400)throw new Error('Callback redirects are not allowed');
 if(response.status<200||response.status>=300)return {accepted:false,status:response.status};
 if(verification){
  let actual;
  try{actual=JSON.parse(response.body)?.challenge;}catch{}
  if(!verifyChallengeResponse(event.challenge,actual))throw new Error('Callback challenge verification failed');
 }
 return {accepted:true,status:response.status,...(verification?{challenge:JSON.parse(response.body).challenge}:{})};
}
