const workerPattern=/^owp-work-[a-f0-9]{12}$/;
const uuidPattern=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function inspectDeploymentTarget(config,endpoint){
 const reasons=[];
 const name=config?.name;
 if(typeof name!=='string'||!workerPattern.test(name))reasons.push('Worker name is not an OpenWayPoint-generated isolated instance name.');
 if(config?.vars?.ENVIRONMENT!=='qa')reasons.push('Worker has no explicit QA environment marker; legacy or unknown environments are never auto-deployed.');
 if(config?.vars?.INSTANCE!==name)reasons.push('INSTANCE does not match the configured Worker name.');
 if(config?.workers_dev!==true)reasons.push('workers_dev must be enabled.');
 if(config?.preview_urls!==false)reasons.push('preview_urls must be disabled.');
 if(Array.isArray(config?.routes)&&config.routes.length)reasons.push('Custom routes are not allowed for an isolated QA Worker.');
 if(Array.isArray(config?.custom_domains)&&config.custom_domains.length)reasons.push('Custom domains are not allowed for an isolated QA Worker.');
 if(typeof endpoint?.base!=='string')reasons.push('Installed endpoint base URL is missing.');
 else{
  try{
   const u=new URL(endpoint.base);
   const labels=u.hostname.split('.');
   if(u.protocol!=='https:'||labels.length!==4||labels[0]!==name||!/^([a-z0-9-]+)$/.test(labels[1])||labels[2]!=='workers'||labels[3]!=='dev'||u.pathname!=='/'||u.search||u.hash)reasons.push('Installed endpoint does not exactly match this Worker’s account-scoped workers.dev origin.');
  }catch{reasons.push('Installed endpoint base URL is invalid.');}
 }
 const dbs=config?.d1_databases;
 if(!Array.isArray(dbs)||dbs.length!==1)reasons.push('Exactly one isolated D1 database binding is required.');
 else{
  const db=dbs[0];
  if(db.binding!=='DB'||db.database_name!==name+'-data'||typeof db.database_id!=='string'||!uuidPattern.test(db.database_id))
   reasons.push('D1 binding does not match the isolated Worker/database naming convention.');
 }
 const cron=config?.triggers?.crons;
 if(!Array.isArray(cron)||cron.length!==1||cron[0]!=='* * * * *')reasons.push('Expected the one-minute QA outbox Cron trigger is missing.');
 return {safe:reasons.length===0,environment:config?.vars?.ENVIRONMENT??'unknown',workerName:typeof name==='string'?name:'unknown',reasons};
}

export function assertSafeDeploymentTarget(config,endpoint){
 const result=inspectDeploymentTarget(config,endpoint);
 if(!result.safe)throw new Error('Deployment blocked: target is not verifiably isolated QA. '+result.reasons.join(' '));
 return result;
}
