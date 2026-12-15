import {test} from 'node:test';
import {strict as a} from 'node:assert';
import {change} from './topics.mjs';
import {setProfile,validateProfile} from './board-profile.mjs';
test('same storage model, generic metadata, original link and version history',()=>{
 const xs=[];
 const r=change(xs,'save_topic',{title:'QA fixture',context:'Start',next:'Original'},true);
 setProfile(r,{work_area:'工作',kind:'topic',origin:'https://chatgpt.com/c/aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee?example=1'},xs,true);
 a.equal(r.board.origin,'https://chatgpt.com/c/aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee');
 setProfile(r,{next:'New',work_state:'in_progress',_ownerFocus:true},xs);
 a.equal(r.revision,2);a.equal(r.history[0].next,'Original');a.equal(r.history.at(-1).next,'New');a.ok(r.board.focus_week);
 a.equal(change(xs,'archive',{id:r.id,revision:2}).state,'archived');
 a.equal(change(xs,'unarchive',{id:r.id,revision:3}).history[0].next,'Original');
});
test('browser owner profile rejects arbitrary fields and unsafe URLs',()=>{
 a.throws(()=>validateProfile({grants:'no'}));a.throws(()=>validateProfile({source:'javascript:foo()'}));
 a.throws(()=>validateProfile({origin:'https://example.invalid/c/aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee'}));
});
