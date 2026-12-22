import {
 createTask,getTask,claimTask,submitTaskResult,failTask
} from './mcp-event-registry.mjs';

const string=(max,description)=>({type:'string',minLength:1,maxLength:max,description});
const taskId=string(128,'Task identifier returned by create_task.');
const taskTools=[
 {
  name:'create_task',
  description:'Create an asynchronous task for the connected Dot worker. Use queue_id "main" unless another subscribed queue is configured. Save both taskId and the one-time originToken; the originating chat must subscribe to task.completed with both values so the result returns to this exact conversation.',
  inputSchema:{type:'object',properties:{queue_id:string(128,'Dot queue; normally main.'),title:string(160,'Short task title.'),brief:string(8192,'Complete task brief and acceptance criteria.'),idempotency_key:string(128,'A fresh random key reused only when retrying this exact create request.')},required:['queue_id','title','brief','idempotency_key'],additionalProperties:false},
  annotations:{readOnlyHint:false,destructiveHint:false,openWorldHint:false}
 },
 {
  name:'get_task',
  description:'Retrieve a task brief and status by task ID. Does not reveal the originating chat capability token.',
  inputSchema:{type:'object',properties:{task_id:taskId},required:['task_id'],additionalProperties:false},
  annotations:{readOnlyHint:true,destructiveHint:false,openWorldHint:false}
 },
 {
  name:'claim_task',
  description:'Atomically claim a queued task for this Dot worker. The server identifies the worker from its authenticated connection; competing workers cannot hold the same active lease.',
  inputSchema:{type:'object',properties:{task_id:taskId,lease_ms:{type:'integer',minimum:10000,maximum:600000}},required:['task_id'],additionalProperties:false},
  annotations:{readOnlyHint:false,destructiveHint:false,openWorldHint:false}
 },
 {
  name:'submit_task_result',
  description:'Submit the completed result for a task claimed by this Dot worker. Completion is idempotent for the same worker and result. The server emits task.completed only to the originating chat subscription.',
  inputSchema:{type:'object',properties:{task_id:taskId,result:string(49152,'Completed result, including relevant evidence and limitations.')},required:['task_id','result'],additionalProperties:false},
  annotations:{readOnlyHint:false,destructiveHint:false,openWorldHint:false}
 },
 {
  name:'fail_task',
  description:'Mark a claimed task as failed with a concise reason. The server emits task.failed only to the originating chat subscription.',
  inputSchema:{type:'object',properties:{task_id:taskId,error:string(2000,'Failure reason.')},required:['task_id','error'],additionalProperties:false},
  annotations:{readOnlyHint:false,destructiveHint:false,openWorldHint:false}
 },
 {
  name:'get_task_result',
  description:'Retrieve the result and terminal status of a task. Does not reveal the originating chat capability token.',
  inputSchema:{type:'object',properties:{task_id:taskId},required:['task_id'],additionalProperties:false},
  annotations:{readOnlyHint:true,destructiveHint:false,openWorldHint:false}
 }
];

export {taskTools};

export function callTask(state,params,{owner,workerId}){
 const tool=taskTools.find(t=>t.name===params?.name),args=params?.arguments;
 if(!tool||!args||typeof args!=='object'||Array.isArray(args))return {isError:true,content:[{type:'text',text:'Invalid task tool call.'}]};
 const schema=tool.inputSchema;
 if(schema.required.some(k=>!Object.hasOwn(args,k))||Object.keys(args).some(k=>!Object.hasOwn(schema.properties,k)))return {isError:true,content:[{type:'text',text:'Invalid task tool arguments.'}]};
 for(const [key,value] of Object.entries(args)){
  const rule=schema.properties[key];
  if(rule.type==='string'&&(typeof value!=='string'||!value.trim()||value.length>rule.maxLength))return {isError:true,content:[{type:'text',text:'Invalid task tool arguments: '+key}]};
  if(rule.type==='integer'&&(!Number.isSafeInteger(value)||value<rule.minimum||value>rule.maximum))return {isError:true,content:[{type:'text',text:'Invalid task tool arguments: '+key}]};
 }
 try{
  let result;
  if(tool.name==='create_task')result=createTask(state,{owner,queueId:args.queue_id,title:args.title,brief:args.brief,idempotencyKey:args.idempotency_key});
  else if(tool.name==='get_task')result=getTask(state,{owner,taskId:args.task_id});
  else if(tool.name==='claim_task')result=claimTask(state,{owner,taskId:args.task_id,workerId,leaseMs:args.lease_ms??120000});
  else if(tool.name==='submit_task_result')result=submitTaskResult(state,{owner,taskId:args.task_id,workerId,result:args.result});
  else if(tool.name==='fail_task')result=failTask(state,{owner,taskId:args.task_id,workerId,error:args.error});
  else if(tool.name==='get_task_result'){
   const task=getTask(state,{owner,taskId:args.task_id});
   result={taskId:task.taskId,status:task.status,result:task.result,error:task.error,completedAt:task.completedAt??null};
  }
  return {content:[{type:'text',text:JSON.stringify(result)}]};
 }catch(error){
  return {isError:true,content:[{type:'text',text:error.message||'Task operation failed.'}]};
 }
}
