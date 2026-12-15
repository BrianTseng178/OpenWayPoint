import {test} from 'node:test';
import {strict as assert} from 'node:assert';
import {handler,hash} from './core.mjs';
import {change} from './topics.mjs';
const origin='https://fixture.invalid';
const token='x'.repeat(43);
const archived={id:'qa-id',title:'Legacy synthetic item',context:'fixture',state:'archived',revision:2,history:[{next:'Start'},{action:'archive'}]};
function fixture(lifecycle){
 const store={version:2,data:{grants:{[hash(token)]:{kind:'access',cid:'chatgpt',exp:Date.now()+120000,...(lifecycle?{lifecycle:true}:{})}},topics:[structuredClone(archived)],used:[]}};
 const f=handler({base:origin,until:Date.now()+120000},{read:async()=>structuredClone(store),write:async(version,data)=>{if(version!==store.version)return false;store.version++;store.data=data;return true}});
 return async(method,params)=>await (await f(new Request(origin+'/mcp',{method:'POST',headers:{'content-type':'application/json',authorization:'Bearer '+token},body:JSON.stringify({jsonrpc:'2.0',id:1,method,params})}))).json();
}
test('existing RC1 authorization preserves the three prior tools without expanding privileges',async()=>{
 const f=fixture(false);
 const out=await f('tools/list');
 assert.deepEqual(out.result.tools.map(x=>x.name),['save_topic','find_topic','update_topic']);
 assert.ok(!out.result.tools[1].inputSchema.properties.state);
 const result=await f('tools/call',{name:'find_topic',arguments:{id:archived.id,state:'archived'}});
 assert.ok(result.result.isError);
 const change=await f('tools/call',{name:'change_topic_state',arguments:{id:archived.id,revision:2,action:'unarchive'}});
 assert.ok(change.result.isError);
});
test('new authorization sees archived records, keeps ID, and advances revision',async()=>{
 const f=fixture(true);
 const out=await f('tools/list');
 assert.ok(out.result.tools.some(x=>x.name==='change_topic_state'));
 const call=await f('tools/call',{name:'change_topic_state',arguments:{id:archived.id,revision:2,action:'unarchive'}});
 const row=JSON.parse(call.result.content[0].text);
 assert.equal(row.id,archived.id);assert.equal(row.state,'active');assert.equal(row.revision,3);assert.equal(row.history[0].next,'Start');
});
test('owner-only irreversible deletion retains legacy title requirement',()=>{
 const list=[{...archived,state:'trash'}];
 assert.throws(()=>change(list,'purge',{id:archived.id,revision:2,confirm:archived.title}));
 assert.throws(()=>change(list,'purge',{id:archived.id,revision:2,confirm:'wrong'},true));
 assert.equal(list.length,1);
 assert.deepEqual(change(list,'purge',{id:archived.id,revision:2,confirm:archived.title},true),{removed:archived.id});
});
