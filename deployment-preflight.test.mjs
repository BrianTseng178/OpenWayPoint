import test from 'node:test';
import assert from 'node:assert/strict';
import {inspectDeploymentTarget,assertSafeDeploymentTarget} from './deployment-preflight.mjs';

const config=()=>({
 name:'owp-work-a1b2c3d4e5f6',workers_dev:true,preview_urls:false,
 vars:{INSTANCE:'owp-work-a1b2c3d4e5f6',ENVIRONMENT:'qa'},
 routes:[],custom_domains:[],
 d1_databases:[{binding:'DB',database_name:'owp-work-a1b2c3d4e5f6-data',database_id:'123e4567-e89b-42d3-a456-426614174000'}],
 triggers:{crons:['* * * * *']}
});
const endpoint=()=>({base:'https://owp-work-a1b2c3d4e5f6.sofitbrian.workers.dev',endpoint:'https://owp-work-a1b2c3d4e5f6.sofitbrian.workers.dev/mcp'});

test('accepts a fully marked isolated QA Worker with its account-scoped workers.dev origin',()=>{
 assert.equal(inspectDeploymentTarget(config(),endpoint()).safe,true);
 assert.doesNotThrow(()=>assertSafeDeploymentTarget(config(),endpoint()));
});

test('blocks legacy installations whose environment cannot be proven',()=>{
 const c=config();delete c.vars.ENVIRONMENT;
 const result=inspectDeploymentTarget(c,endpoint());
 assert.equal(result.safe,false);
 assert.match(result.reasons.join(' '),/no explicit QA environment marker/);
 assert.throws(()=>assertSafeDeploymentTarget(c,endpoint()),/Deployment blocked/);
});

test('blocks custom production routes, domains and endpoint mismatch',()=>{
 for(const mutate of [
  c=>{c.routes=['example.com/*'];},
  c=>{c.custom_domains=['example.com'];},
  c=>{c.workers_dev=false;},
  c=>{c.preview_urls=true;}
 ]){
  const c=config();mutate(c);
  assert.equal(inspectDeploymentTarget(c,endpoint()).safe,false);
 }
 assert.equal(inspectDeploymentTarget(config(),{base:'https://different.sofitbrian.workers.dev'}).safe,false);
 assert.equal(inspectDeploymentTarget(config(),{base:'https://owp-work-a1b2c3d4e5f6.workers.dev'}).safe,false);
});

test('blocks a D1 binding that could point at another environment',()=>{
 const c=config();c.d1_databases[0].database_name='production-data';
 assert.equal(inspectDeploymentTarget(c,endpoint()).safe,false);
 const d=config();d.d1_databases.push({...d.d1_databases[0]});
 assert.equal(inspectDeploymentTarget(d,endpoint()).safe,false);
});

test('blocks malformed or non-generated Worker names',()=>{
 const c=config();c.name='production';
 assert.equal(inspectDeploymentTarget(c,endpoint()).safe,false);
});
