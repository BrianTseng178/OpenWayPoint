import {randomUUID} from 'node:crypto';

function requireValue(ok, message='Invalid input') {
  if (!ok) throw Object.assign(new Error(message), {status:400});
}
function string(value, limit=800) {
  requireValue(typeof value==='string' && value.trim() && value.length<=limit);
  return value.trim();
}
const stateOf=row=>row.state??'active';
const active=row=>stateOf(row)==='active';
export const recoverableActions=Object.freeze(['archive','unarchive','trash','restore']);
const searchStates=['active','archived','trash'];
const transitions={
 archive:{active:'archived'},unarchive:{archived:'active'},
 trash:{active:'trash',archived:'trash'},restore:{trash:'active'},
 complete:{active:'active'},reopen:{active:'active'}
};

export function change(topics, action, input, owner=false) {
  requireValue(input && typeof input==='object' && !Array.isArray(input));
  const now=new Date().toISOString();
  if(action==='find_topic'){
    requireValue(Boolean(input.id)!==Boolean(input.query));
    const state=input.state??'active';
    requireValue(searchStates.includes(state),'Unknown search state');
    if(input.id)return topics.filter(r=>stateOf(r)===state&&r.id===input.id);
    const q=string(input.query).toLowerCase();
    return topics.filter(r=>stateOf(r)===state&&JSON.stringify(r).toLowerCase().includes(q)).slice(0,5);
  }
  if(action==='save_topic'){
    const title=string(input.title,150),context=string(input.context),next=string(input.next);
    const area=string(input.area??'General',80),kind=input.kind??'discussion';
    requireValue(['discussion','task'].includes(kind));
    const source=input.source?string(input.source):null;
    if(source){
      const u=URL.parse(source);
      requireValue(u?.protocol==='https:'&&!u.username&&!u.password,'Use an HTTPS source');
    }
    const prev=topics.find(r=>r.title.normalize('NFKC').toLowerCase()===title.normalize('NFKC').toLowerCase()&&(r.area??'General')===area);
    if(prev){
      requireValue(active(prev)&&prev.context===context&&prev.history[0].next===next&&(prev.kind??'discussion')===kind&&(prev.source??null)===source,'Title already in use');
      return prev;
    }
    const row={id:randomUUID(),title,area,kind,source,context,state:'active',revision:1,history:[{next,at:now}]};
    topics.push(row);
    return row;
  }
  const row=topics.find(r=>r.id===input.id);
  if(!row||row.revision!==input.revision)throw Object.assign(new Error('Missing topic or revision conflict'),{status:409});
  const state=row.state??'active';
  const event={action,at:now};
  if(action==='update_topic'){
    requireValue(active(row)&&!row.completed);
    event.decision=string(input.decision);
    event.next=string(input.next);
  }else{
    requireValue(owner||recoverableActions.includes(action));
    if(action==='purge'){
      requireValue(state==='trash'&&input.confirm===row.title,'Type the exact title');
      topics.splice(topics.indexOf(row),1);
      return {removed:row.id};
    }
    requireValue(Object.hasOwn(transitions,action)&&Object.hasOwn(transitions[action],state));
    if(action==='trash')row.beforeTrash=state;
    row.state=action==='restore'?(row.beforeTrash??'active'):transitions[action][state];
    if(action==='restore')delete row.beforeTrash;
    if(action==='complete'||action==='reopen'){
      requireValue(Boolean(row.completed)!==(action==='complete'));
      row.completed=action==='complete';
    }
  }
  row.history.push(event);
  row.revision++;
  return row;
}
