import {strict as a} from 'node:assert';
import {readFileSync as read} from 'node:fs';
import {randomBytes,createHash} from 'node:crypto';
import {join} from 'node:path';
import {checkDeployment} from './deployment-check.mjs';
const dir=process.argv[2];
if(!dir||process.argv[3]!=='--isolated-synthetic-only')throw Error('Use a dedicated, disposable QA instance with synthetic data only.');
const {base}=JSON.parse(read(join(dir,'.local/endpoint.json')));
const owner=read(join(dir,'.local/owner.txt'),'utf8').trim();
const send=(path,data,headers={},ctype='application/json')=>fetch(base+path,{method:'POST',headers:{'content-type':ctype,...headers},body:typeof data==='string'?data:JSON.stringify(data),signal:AbortSignal.timeout(15000),redirect:'manual'});
const req=(action,input={})=>send('/owner',{action,input},{origin:base,'x-owner':owner});
const form=x=>new URLSearchParams(x).toString();
const val=async(r,expect=200)=>{a.equal(r.status,expect);return r.json()};
const raw=()=>randomBytes(32).toString('base64url');
const callback='https://chatgpt.com/connector_platform_oauth_redirect';
let token,r,title='QA lifecycle '+randomBytes(6).toString('hex'),n=0;
const rpc=async(method,params={})=>val(await send('/mcp',{jsonrpc:'2.0',id:1,method,params},{authorization:'Bearer '+token.access_token}));
const call=async(name,args)=>{const out=await rpc('tools/call',{name,arguments:args});a.ok(!out.error&&!out.result?.isError,JSON.stringify(out));return JSON.parse(out.result.content[0].text);};
const find=(state)=>call('find_topic',{id:r.id,...(state?{state}:{})});
const change=async action=>{r=await call('change_topic_state',{id:r.id,revision:r.revision,action});};
const step=async(label,run)=>{await run();++n;console.log('PASS '+label)};
await step('HTTPS/OAuth discovery and anonymous 401',()=>checkDeployment(base));
await step('owner-authorized pairing and RC2 tool contract',async()=>{
 const {pin}=await val(await req('new_pairing_code')),verifier=raw();
 const challenge=createHash('sha256').update(verifier).digest('base64url');
 const q={client_id:'chatgpt',redirect_uri:callback,response_type:'code',resource:base+'/mcp',scope:'topics',state:raw(),code_challenge_method:'S256',code_challenge:challenge};
 const auth=await send('/authorize?'+form(q),form({pin}),{origin:base},'application/x-www-form-urlencoded');
 a.equal(auth.status,303);const u=new URL(auth.headers.get('location'));a.equal(u.searchParams.get('state'),q.state);
 token=await val(await send('/token',form({grant_type:'authorization_code',client_id:q.client_id,code:u.searchParams.get('code'),code_verifier:verifier,redirect_uri:callback,resource:q.resource}),{},'application/x-www-form-urlencoded'));
 const t=(await rpc('tools/list')).result.tools;
 a.deepEqual(t.map(x=>x.name),['save_topic','find_topic','update_topic','change_topic_state']);
 a.ok(t.at(-1).annotations.destructiveHint);a.ok(!t.at(-1).inputSchema.properties.action.enum.includes('purge'));
});
await step('add, exact duplicate is same ID, update V2 and retain V1',async()=>{
 const body={title,context:'SYNTHETIC RELEASE TEST ONLY',next:'Start'};
 r=await call('save_topic',body);const dup=await call('save_topic',body);
 a.equal(r.id,dup.id);
 r=await call('update_topic',{id:r.id,revision:r.revision,decision:'Proceed',next:'Continue'});
 a.equal(r.revision,2);a.deepEqual(r.history.map(h=>h.next),['Start','Continue']);
});
const permanentId=r.id;
await step('archive hides from active; explicitly find archived and retain revisions',async()=>{
 await change('archive');a.equal(r.state,'archived');a.deepEqual(await find(),[]);
 a.deepEqual(await find('archived'),[r]);a.equal(r.revision,3);
});
await step('stale version rejected without changing the record',async()=>{
 const stale=await rpc('tools/call',{name:'change_topic_state',arguments:{action:'unarchive',id:r.id,revision:2}});
 a.ok(stale.result.isError);a.deepEqual(await find('archived'),[r]);
});
await step('unarchive and restore same active ID',async()=>{
 await change('unarchive');a.equal(r.state,'active');a.equal(r.id,permanentId);a.deepEqual(await find(),[r]);
});
await step('trash is recoverable and excluded from active reads',async()=>{
 await change('trash');a.equal(r.state,'trash');a.deepEqual(await find(),[]);a.deepEqual(await find('trash'),[r]);
 await change('restore');a.equal(r.state,'active');a.equal(r.id,permanentId);
});
await step('owner web action uses same transitions; archived -> trash -> archived',async()=>{
 for(const action of ['archive','trash','restore'])r=await val(await req(action,{id:r.id,revision:r.revision}));
 a.equal(r.state,'archived');a.equal(r.id,permanentId);a.deepEqual(await find('archived'),[r]);
});
await step('permanent delete not allowed via MCP and requires exact-title owner confirmation',async()=>{
 r=await val(await req('trash',{id:r.id,revision:r.revision}));
 const blocked=await rpc('tools/call',{name:'change_topic_state',arguments:{id:r.id,revision:r.revision,action:'purge'}});
 a.equal(blocked.error.code,-32602);
 await val(await req('purge',{id:r.id,revision:r.revision,confirm:'not the title'}),400);
 a.deepEqual(await find('trash'),[r]);
});
await step('owner permanently removes synthetic record; backup restore does not revive it',async()=>{
 const backup=await val(await req('backup'));
 a.deepEqual(await val(await req('purge',{id:r.id,revision:r.revision,confirm:r.title})),{removed:r.id});
 a.deepEqual(await find('trash'),[]);a.deepEqual(await find('archived'),[]);a.deepEqual(await find(),[]);
 a.deepEqual(await val(await req('restore_backup',{snapshot:backup.snapshot})),{restored:0});
 a.ok(!(await val(await req('list'))).some(x=>x.id===r.id));
});
await step('disconnect invalidates the real QA credential',async()=>{
 await val(await req('disconnect_chatgpt'));
 const blocked=await send('/mcp',{jsonrpc:'2.0',id:2,method:'tools/list'},{authorization:'Bearer '+token.access_token});
 a.equal(blocked.status,401);
});
console.log(n+' deployed checks passed. Protocol/owner API, not native ChatGPT or rendered web interaction.');
