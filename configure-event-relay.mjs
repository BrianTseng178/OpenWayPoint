import {spawnSync} from 'node:child_process';
import {existsSync,readFileSync,writeFileSync} from 'node:fs';
import {createInterface} from 'node:readline/promises';
import {fileURLToPath} from 'node:url';
import {workerUrl,waitForDeployment} from './deployment-check.mjs';

const cli=process.env.OPENWAYPOINT_WRANGLER||'wrangler';
const defaultRelay='https://owp-gate0-bf54ec2e6b-cy3y9vcq8-brian-b7ae.vercel.app/api/mcp-events-egress';
const env={...process.env,WRANGLER_SEND_METRICS:'false'};
function run(args,capture=false){
 const r=spawnSync(cli,args,{env,encoding:'utf8',stdio:capture?['ignore','pipe','inherit']:'inherit'});
 if(r.error||r.status!==0)throw Error('Wrangler did not complete: '+args.slice(0,2).join(' '));
 return r.stdout||'';
}
process.chdir(fileURLToPath(new URL('.',import.meta.url)));
if(!process.stdin.isTTY)throw Error('Run this command in an interactive terminal.');
if(!existsSync('wrangler.json')||!existsSync('.local/endpoint.json'))throw Error('Run install.mjs first; wrangler.json and .local/endpoint.json are required.');
const config=JSON.parse(readFileSync('wrangler.json','utf8'));
const endpoint=JSON.parse(readFileSync('.local/endpoint.json','utf8'));
if(typeof endpoint.base!=='string'||!/^owp-work-[a-f0-9]{12}\./.test(new URL(endpoint.base).hostname))throw Error('Invalid installed Worker origin.');
const prompt=createInterface({input:process.stdin,output:process.stdout});
console.log('Target Cloudflare Worker:',config.name);
console.log('This deploys only to the Worker in this local wrangler.json. Do not continue if this is your production instance.');
const confirmation=(await prompt.question('Type the exact Worker name to confirm this is the isolated QA instance: ')).trim();
if(confirmation!==config.name){prompt.close();throw Error('QA Worker confirmation did not match; no deployment performed.');}
const relayUrl=(await prompt.question('Vercel relay URL (Enter for the isolated QA preview): ')).trim()||process.env.OPENWAYPOINT_EGRESS_RELAY_URL||defaultRelay;
prompt.close();
const relay=new URL(relayUrl);
if(relay.protocol!=='https:'||!relay.hostname.endsWith('.vercel.app')||relay.pathname!=='/api/mcp-events-egress'||relay.search||relay.hash)throw Error('Relay must be the HTTPS Vercel /api/mcp-events-egress endpoint.');
config.vars??={};
config.vars.BASE_URL=endpoint.base;
config.vars.EGRESS_RELAY_URL=relay.href;
config.triggers??={};
config.triggers.crons=['* * * * *'];
writeFileSync('wrangler.json',JSON.stringify(config,null,2));
console.log('\nIn Vercel Project Settings → Deployment Protection → Protection Bypass for Automation, copy the secret named “OpenWayPoint QA MCP event relay”.');
console.log('Wrangler will now prompt for that secret. It is stored as a Worker secret and is not written to this folder.');
run(['secret','put','VERCEL_AUTOMATION_BYPASS_SECRET','--config','wrangler.json']);
const output=run(['deploy','--config','wrangler.json'],true);
const deployedBase=workerUrl(output,config.name);
if(deployedBase!==endpoint.base)throw Error('Worker origin changed unexpectedly; stop and verify the deployment before using event routing.');
await waitForDeployment(endpoint.base);
writeFileSync('.local/event-relay.json',JSON.stringify({relayUrl:relay.href,configuredAt:new Date().toISOString()},null,2));
console.log('\nRelay configuration deployed to:',endpoint.base);
console.log('Relay endpoint:',relay.href);
console.log('MCP Events and task tools are now enabled only if the Vercel preview accepts the configured bypass secret.');
