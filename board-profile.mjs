const shortFields={title:150,project:120,category:80,work_area:80,background:800,insight:800,reason:800,next:800,review_note:800,review_date:10,restart_condition:800,related_id:36,closure_summary:800,asset_url:800,source:800,origin:800,capture_id:36,kind:12,work_state:24,change_note:160};
const states=['not_started','in_progress','waiting','completed','deferred','terminated'];
const validId=x=>/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(x);
const originPath=/^\/(?:g\/g-p-[a-z0-9-]+\/)?c\/[a-f0-9-]{36}\/?$/i;
const err=(s=400,m='欄位格式不正確')=>{throw Object.assign(new Error(m),{status:s});};
const week=()=>{const d=new Date(Date.now()+8*3600000);d.setUTCDate(d.getUTCDate()-(d.getUTCDay()+6)%7);return d.toISOString().slice(0,10)};
function url(str,origin=false){
 if(!str)return '';
 const u=URL.parse(str);
 if(!u||u.protocol!=='https:'||u.username||u.password)err();
 if(origin&&(u.hostname!=='chatgpt.com'||u.port||!originPath.test(u.pathname)))err(400,'請填有效的私人 ChatGPT 對話網址');
 if(origin){u.search='';u.hash='';}
 return u.href;
}
function fields(input){
 if(!input||typeof input!=='object'||Array.isArray(input))err();
 const o={};
 for(const [k,v] of Object.entries(input)){
  if(k==='_ownerFocus'){if(typeof v!=='boolean')err();o[k]=v;continue}
  if(k==='follow_up_sources'){if(!Array.isArray(v)||v.length>8||v.some(x=>typeof x!=='string'||x.length>800))err();o[k]=v.map(x=>url(x,true));continue}
  if(!Object.hasOwn(shortFields,k)||typeof v!=='string'||v.length>shortFields[k])err();
  o[k]=v.trim();
 }
 if(o.title!==undefined&&!o.title)err();
 if(o.kind&&!['topic','task'].includes(o.kind))err();
 if(o.work_state&&!states.includes(o.work_state))err();
 for(const k of ['related_id','capture_id'])if(o[k]&&!validId(o[k]))err();
 if(o.review_date&&(!/^\d{4}-\d{2}-\d{2}$/.test(o.review_date)||!Number.isFinite(Date.parse(o.review_date))))err();
 for(const k of ['asset_url','source','origin'])if(k in o)o[k]=url(o[k],k==='origin');
 return o;
}
export function setProfile(row,input,topics,creating=false){
 const o=fields(input);
 const prior=row.board??{};
 if(!creating&&row.state==='trash')err(409,'請先復原議題再編輯');
 if(prior.origin&&o.origin&&o.origin!==prior.origin)err(409,'不可覆寫既有原始對話');
 if(o.title&&topics.some(r=>r!==row&&r.title.normalize('NFKC').toLowerCase()===o.title.normalize('NFKC').toLowerCase()&&(r.area??'General')===(o.work_area||row.area||'General')))err(409,'相同工作領域已有同名議題');
 if(o.related_id&&(o.related_id===row.id||!topics.some(r=>r.id===o.related_id)))err(400,'找不到可關聯的原議題');
 if(o._ownerFocus&&((row.state??'active')!=='active'||row.completed||['completed','deferred','terminated'].includes(o.work_state||prior.work_state)))err(409,'只可聚焦未結案議題');
 const before={};
 for(const k of ['title','source','background','reason','insight','next','work_area','work_state','kind','origin','review_note','closure_summary','review_date','restart_condition','asset_url','related_id']){
  if(k in o&&String(prior[k]??row[k]??'')!==o[k])before[k]=prior[k]??row[k]??null;
 }
 if(o.title)row.title=o.title;
 if(o.work_area)row.area=o.work_area;
 if(o.kind)row.kind=o.kind==='task'?'task':'discussion';
 if('source' in o)row.source=o.source||null;
 if('background' in o)row.context=o.background||'未記錄。';
 if(o.work_state)row.completed=o.work_state==='completed';
 const meta={...prior,...o};
 delete meta._ownerFocus;delete meta.change_note;delete meta.title;delete meta.kind;delete meta.source;delete meta.work_area;delete meta.background;delete meta.next;
 if(prior.origin&&!o.origin)meta.origin=prior.origin;
 if(o.follow_up_sources)meta.follow_up_sources=[...new Set([...(prior.follow_up_sources??[]),...o.follow_up_sources])].slice(0,8);
 if('_ownerFocus' in o)meta.focus_week=o._ownerFocus?week():'';
 if(row.completed||['deferred','terminated'].includes(meta.work_state))meta.focus_week='';
 row.board=meta;
 if(!creating){row.revision++;row.history.push({action:'edit',at:new Date().toISOString(),note:o.change_note||'編輯紀錄',before,...(o.next?{next:o.next}:{})});}
 return row;
}
export const validateProfile=fields;
