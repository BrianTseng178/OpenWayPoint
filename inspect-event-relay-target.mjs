import {existsSync,readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {inspectDeploymentTarget} from './deployment-preflight.mjs';

process.chdir(fileURLToPath(new URL('.',import.meta.url)));
if(!existsSync('wrangler.json')||!existsSync('.local/endpoint.json')){
 console.log(JSON.stringify({safe:false,environment:'unknown',workerName:'unknown',reasons:['wrangler.json or .local/endpoint.json is missing.']},null,2));
 process.exitCode=2;
}else{
 const config=JSON.parse(readFileSync('wrangler.json','utf8'));
 const endpoint=JSON.parse(readFileSync('.local/endpoint.json','utf8'));
 const result=inspectDeploymentTarget(config,endpoint);
 console.log(JSON.stringify(result,null,2));
 if(!result.safe)process.exitCode=2;
}
