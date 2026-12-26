// What every example uses. An actor has add, patch, del, act; ui-driver.mjs gives the same four on the screens.
import fs from 'node:fs'; import {site} from './lib.mjs';
export const PORT=process.env.PORT_||'8083', DB=process.env.DB||'clk'; export const s=site(PORT,DB); export const O=s.origin;
const names={olive:'olive.grant',dana:'dana.whitfield',mira:'mira.holt',priya:'priya.nair',theo:'theo.banks',marcus:'marcus.reyes',martin:'martin.voss',keira:'keira.lund',evan:'evan.park',ella:'ella.stone',adam:'adam.quill'};
export const U={}, id={}; for(const [k,n] of Object.entries(names)){ U[k]=await s.as(n); id[k]=(await s.sql(`select id from sys_user where email='${n}@example.com'`))[0].id; }
export const UI=process.env.UI==='1'; export let screen=null; if(UI){ screen=await import('./ui-driver.mjs'); for(const k of Object.keys(U)){ const x=U[k]; x.rest={act:x.act,add:x.add,patch:x.patch,del:x.del,create:x.create}; } for(const k of Object.keys(U)) Object.assign(U[k],screen.make(s,U,k,s.sql)); }
const R=(u)=>UI?{...u,...u.rest}:u; // fixtures stay on REST
const now=async()=>new Date((await (await fetch(O+'/api/v1/health')).json()).data.timestamp); export const clock=now;
export const TODAY=process.env.TODAY||(await now()).toISOString().slice(0,10);
export const D=(n)=>new Date(Date.parse(TODAY+'T00:00:00Z')+n*864e5).toISOString().slice(0,10); export const at=(n,t)=>`${D(n)}T${t}:00.000Z`;
let n=Number(process.env.SEED||Date.now()%1e7); export const uq=()=>(++n).toString(36).toUpperCase();
export const lines=[]; let bad=0,good=0; export const say=(...a)=>{const t=a.map(x=>typeof x==='string'?x:JSON.stringify(x)).join(' '); lines.push(t); console.log(t);};
export const E={}; export const mk=(ex)=>({say:(...a)=>say(ex,...a), eq:(what,got,want)=>{const ok=JSON.stringify(got)===JSON.stringify(want); ok?good++:bad++; say(`${ex} ${ok?'ok  ':'DIFF'} ${what}: ${JSON.stringify(got)}${ok?'':' but wanted '+JSON.stringify(want)}`); return ok;},
 yes:(what,r)=>{r.ok?good++:bad++; say(`${ex} ${r.ok?'ok  ':'DIFF'} ${what}: ${r.ok?'done'+(typeof msg(r)==='string'&&msg(r)?' "'+msg(r)+'"':''):'refused, '+r.message}`); return r;},
 no:(what,r,re)=>{const ok=!r.ok&&r.status!==0&&(!re||re.test(r.message??'')); ok?good++:bad++; say(`${ex} ${ok?'ok  ':'DIFF'} ${what}: ${r.ok?'was done':'refused, "'+r.message+'"'}`); return r;}});
const msg=(r)=>r.data?.result?.message??r.data?.message??r.data?.data?.message??(typeof r.data==='string'?r.data:''); export const total=()=>({good,bad});
export const rid=(r)=>r.data?.record?.id??r.data?.id;
// fixtures, always over REST: machines, parts, warehouses, goods
export const machine=async(code,v={})=>(await R(U.dana).create('erp_equipment',{code:code+'-'+uq(),name:code[0]+code.slice(1).toLowerCase(),responsible:id.dana,active:true,...v})).id;
export const wh=async()=>(await R(U.keira).create('erp_warehouse',{code:'MAIN-'+uq(),name:'Main '+n.toString(36),keeper:id.marcus})).id;
export const item=async(code,unit='H87',decimals=0,v={})=>(await R(U.keira).create('erp_item',{code:code+'-'+uq(),name:code+' '+n.toString(36),base_unit:unit,decimals,...v})).id;
export const unit=(it,u,holds)=>R(U.keira).create('erp_item_unit',{item:it,unit:u,base_units_per_unit:holds});
export const move=async(u0,v,ls,post=true)=>{const u=R(u0); const m=await u.create('erp_stock_movement',{movement_date:TODAY,...v}); for(const [it,q,un] of ls) await u.create('erp_stock_movement_line',{stock_movement:m.id,item:it,quantity:q,...(un&&{unit:un})}); if(!post) return {ok:true,id:m.id}; const r=await u.act('erp_stock_movement','erp_post_movement',m.id); return {...r,id:m.id};};
export const stock=(w,ls)=>move(U.marcus,{movement_type:'receipt',reason:'purchase',to_warehouse:w},ls);
export const issue=(v,ls,post=true,u=U.marcus)=>move(u,{movement_type:'issue',reason:'own_use',...v},ls,post);
export const back=(v,ls,post=true)=>move(U.marcus,{movement_type:'receipt',reason:'brought_back',...v},ls,post);
export const post=(u,m)=>u.act('erp_stock_movement','erp_post_movement',m); export const reverse=(m)=>U.martin.act('erp_stock_movement','erp_reverse_movement',m);
export const plan=async(eq,v,steps=[],parts=[])=>{ if(UI) return (await U.dana.create('erp_maintenance_plan',{equipment:eq,name:'Service '+uq(),every_unit:'days',counted_from:'when_done',days_before:0,active:true,certificate_required:false,...v,steps,parts})).id; const p=await U.dana.create('erp_maintenance_plan',{equipment:eq,name:'Service '+uq(),every_unit:'days',counted_from:'when_done',days_before:0,active:true,certificate_required:false,...v}); for(const w of steps) await U.dana.create('erp_maintenance_plan_step',{maintenance_plan:p.id,what:w}); for(const [it,q,un] of parts) await U.dana.create('erp_maintenance_plan_part',{maintenance_plan:p.id,item:it,quantity:q,...(un&&{unit:un})}); return p.id;};
// what the database holds
export const P=async(p)=>(await s.sql(`select next_due_on::text next, last_done_on::text last from erp_maintenance_plan where id=$1`,[p]))[0];
export const next=async(p)=>(await P(p)).next;
export const jobs=(p)=>s.sql(`select id,job_number no,status,due_on::text due,planned_for::text planned,overdue,assigned_to who,kind,subject from erp_maintenance_job where plan=$1 order by plan_job_number`,[p]);
export const lastJob=async(p)=>(await jobs(p)).at(-1);
export const J=async(j)=>(await s.sql(`select *,due_on::text due,planned_for::text planned,done_on::text done from erp_maintenance_job where id=$1`,[j]))[0];
export const jobsOf=(eq)=>s.sql(`select id,job_number no,status,kind,subject,assigned_to who,found_by,reported_by from erp_maintenance_job where equipment=$1 order by job_number`,[eq]);
export const steps=(j)=>s.sql(`select id,what,result,note,repair,copied from erp_maintenance_job_step where maintenance_job=$1 order by position,created_at`,[j]);
export const parts=(j)=>s.sql(`select p.id,p.quantity::float q,i.code,p.asked_document asked,p.movement_line line from erp_maintenance_job_part p join erp_item i on i.id=p.item where p.maintenance_job=$1 order by p.position,p.created_at`,[j]);
export const still=(eq)=>s.sql(`select id,started_at f,ended_at t,hours::float h,cause from erp_equipment_standstill where equipment=$1 order by started_at`,[eq]).then(r=>r.map(x=>({...x,f:x.f?.toISOString().slice(0,16),t:x.t?.toISOString().slice(0,16)??null})));
export const M=async(e)=>(await s.sql(`select active,standing_still_since since from erp_equipment where id=$1`,[e]))[0];
export const who=(x)=>Object.keys(id).find(k=>id[k]===x)??x;
export const told=async(u,j,re=/./)=>{const {no}=(await s.sql('select job_number no from erp_maintenance_job where id=$1',[j]))[0]; return (await s.sql(`select title,body_md b from sys_inbox_message where user_id=$1 and title||coalesce(body_md,'') like $2`,[id[u],`%${no}%`])).filter(x=>re.test(x.title));};
export const on=async(w,it)=>Number((await s.sql(`select coalesce(sum(on_hand),0)::float h from erp_stock_balance where warehouse=$1 and item=$2`,[w,it]))[0].h);
// what the two reports show: posted movements only, reversed ones and reversals left out
export const used=async(by,x,it)=>{const r=(await s.sql(`select m.movement_type t, coalesce(sum(l.base_quantity),0)::float q from erp_stock_movement_line l join erp_stock_movement m on m.id=l.stock_movement where m.${by}=$1 and l.item=$2 and m.status='posted' group by 1`,[x,it])); return [r.find(y=>y.t==='issue')?.q??0,r.find(y=>y.t==='receipt')?.q??0];};
export const drafts=async(j)=>(await s.sql(`select m.id,m.movement_number no,m.status,(select json_agg(json_build_array(split_part(i.code,'-',1),l.quantity::float) order by l.line_number) from erp_stock_movement_line l join erp_item i on i.id=l.item where l.stock_movement=m.id) ls from erp_stock_movement m where m.maintenance_job=$1 order by m.movement_number`,[j]));
export const file=async(u,name='note.png',type='image/png')=>{const b=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==','base64'); const p=await u.call('POST','/storage/upload/presigned',{filename:name,mimeType:type,size:b.length}); if(!p.ok) return p; const r=await fetch(O+p.data.uploadUrl,{method:'PUT',headers:p.data.headers,body:b}); const c=await u.call('POST','/storage/upload/complete',{fileId:p.data.fileId}); if(!r.ok||!c.ok) console.log('upload',r.status,c); return p.data.fileId;};
const act=(o)=>(a)=>(u,i,p={})=>u.act(o,a,i,p); const JA=act('erp_maintenance_job'),EA=act('erp_equipment');
export const start=JA('erp_start_maintenance'),finish=JA('erp_finish_maintenance'),cancel=(u,i,p={})=>u.act('erp_maintenance_job','erp_cancel_maintenance',i,{reason:'not this time',...p}),reopen=JA('erp_reopen_maintenance'),ask=(u,i,w)=>u.act('erp_maintenance_job','erp_ask_for_maintenance_parts',i,{from_warehouse:w}),cost=(u,i,c)=>u.act('erp_maintenance_job','erp_enter_maintenance_cost',i,{outside_cost:c});
export const report=EA('erp_report_maintenance_fault'),standsStill=EA('erp_maintenance_stands_still'),runsAgain=EA('erp_maintenance_runs_again'),makeNow=(u,p)=>u.act('erp_maintenance_plan','erp_make_maintenance_job_now',p);
export const save=()=>{fs.mkdirSync('/home/claude/acc/out/ex',{recursive:true}); return (f)=>fs.writeFileSync('/home/claude/acc/out/ex/'+f,lines.join('\n')+'\n');};
