import {randomBytes,createHash} from 'node:crypto';
export function settings(){
 const name='owp-work-'+randomBytes(6).toString('hex');
 const owner=randomBytes(32).toString('base64url');
 const pin=randomBytes(32).toString('base64url');
 const config={name,main:'worker.mjs',compatibility_date:'2026-01-01',rules:[{type:'Text',globs:['**/*.txt'],fallthrough:true}],compatibility_flags:['nodejs_compat'],workers_dev:true,preview_urls:false,observability:{enabled:false},triggers:{crons:['* * * * *']},vars:{INSTANCE:name,ENVIRONMENT:'qa',EXPIRES:String(Number.MAX_SAFE_INTEGER)}};
 const secrets={OWNER_HASH:createHash("sha256").update(owner).digest("base64url"),DATA_KEY:randomBytes(32).toString('hex'),CODE_HASH:createHash('sha256').update(pin).digest('base64url')};
 return {owner,config,secrets};
}
