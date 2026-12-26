// What every example uses: people, items, bills, documents, a run of the plan, and readers of what the database holds. All over REST, each by the person who does it.
import fs from 'node:fs'; import {site} from './lib.mjs';
export const PORT=process.env.PORT_||'8101', DB=process.env.DB||'plan'; export const s=site(PORT,DB); export const q=s.sql; export const A='/home/claude/acc/';
const names={olive:'olive.grant',greta:'greta.lindholm',hanna:'hanna.brandt',marcus:'marcus.reyes',dana:'dana.whitfield',owen:'owen.castellano',tom:'tom.alder',fay:'fay.moreno',priya:'priya.nair',adam:'adam.quill',evan:'evan.park'};
export const U={}, id={}; for(const [k,n] of Object.entries(names)){ U[k]=await s.as(n); id[k]=(await q(`select id from sys_user where email='${n}@example.com'`))[0].id; }
export const clock=async()=>new Date((await (await fetch(s.origin+'/api/v1/health')).json()).data.timestamp);
export const TODAY=process.env.TODAY||(await clock()).toISOString().slice(0,10);
export const D=(n)=>n===undefined||n===null?null:new Date(Date.parse(TODAY+'T00:00:00Z')+n*864e5).toISOString().slice(0,10);
export const dn=(d)=>d===null||d===undefined?null:'T'+((n)=>n===0?'':n>0?'+'+n:'−'+-n)(Math.round((Date.parse((d instanceof Date?new Date(d-d.getTimezoneOffset()*6e4).toISOString():String(d)).slice(0,10)+'T00:00:00Z')-Date.parse(TODAY+'T00:00:00Z'))/864e5));
let n=Number(process.env.SEED||Date.now()%1e8); export const uq=()=>(++n).toString(36).toUpperCase();
export const lines=[]; let good=0,bad=0; export const say=(...a)=>{const x=a.map(v=>typeof v==='string'?v:JSON.stringify(v)).join(' '); lines.push(x); if(!process.env.QUIET||/DIFF|total|run /.test(x)) console.log(x);};
export const total=()=>({good,bad});
export const mk=(ex)=>({ex,say:(...a)=>say(ex,...a), eq:(what,got,want)=>{const g=JSON.stringify(got),w=JSON.stringify(want),ok=g===w; ok?good++:bad++; say(`${ex} ${ok?'ok  ':'DIFF'} ${what}: ${g}${ok?'':'\n      but wanted '+w}`); return ok;},
 yes:(what,r)=>{r.ok?good++:bad++; say(`${ex} ${r.ok?'ok  ':'DIFF'} ${what}: ${r.ok?'done'+(msg(r)?' "'+msg(r)+'"':''):'refused, '+r.code+' '+r.message}`); return r;},
 no:(what,r,re)=>{const ok=!r.ok&&r.status<500&&r.status!==0&&(!re||re.test(r.message??'')); ok?good++:bad++; say(`${ex} ${ok?'ok  ':'DIFF'} ${what}: ${r.ok?'was done':'refused '+r.status+', "'+r.message+'"'}`); return r;}});
export const msg=(r)=>{const d=r.data; const m=d?.result?.message??d?.message??d?.data?.message??d?.result??d; return typeof m==='string'?m:m?JSON.stringify(m).slice(0,600):'';};
export const must=(r,w='')=>{if(!r.ok) throw new Error(`setup ${w}: ${r.status} ${r.code} ${r.message}`); return r;};
export const once=async(key,f)=>{const file=A+`out/once-${DB}.json`; const m=fs.existsSync(file)?JSON.parse(fs.readFileSync(file)):{}; if(!m[key]){ m[key]=await f(); fs.writeFileSync(file,JSON.stringify(m)); } return m[key];};
// master data
const code=(c,x)=>c+'-'+x;
export const mkWh=async(c,v={})=>(await U.priya.create('erp_warehouse',{code:code(c,uq()),name:c[0]+c.slice(1).toLowerCase()+' '+n.toString(36),keeper:id.marcus,...v})).id;
export const mkSup=async(name,v={})=>(await U.priya.create('erp_supplier',{code:'S'+uq(),name,...v})).id;
export const MAIN=await once('MAIN',async()=>{const w=await mkWh('MAIN'); const [st]=await q('select id from erp_settings'); must(await U.priya.patch('erp_settings',st.id,{main_warehouse:w}),'main'); return w;});
export const TIMBER=await once('TIMBER',()=>mkSup('Timber Yard')), FIX=await once('FIX',()=>mkSup('Fix Shop'));
export const CUST=await once('CUST',async()=>(await U.priya.create('erp_customer',{code:'C'+uq(),name:'Harbor Hotel'})).id);
export const settings=async(v)=>{const [st]=await q('select id from erp_settings'); return U.priya.patch('erp_settings',st.id,v);};
// a world: the items of one example have codes of their own
export const world=()=>{ const x=uq(); const I={}; const w={x,I,
 item:async(c,v={})=>{ const {need=true,...r}=v; I[c]=(await U.priya.create('erp_item',{code:code(c,x),name:c+' '+x,base_unit:'H87',decimals:0,preferred_supplier:TIMBER,...(need&&{planned_by:'need',get_it_by:'buying'}),...r})).id; return I[c]; },
 pin:(v={})=>w.item('PIN',{days_to_get_it:5,...v}),
 set:(c,v)=>U.priya.patch('erp_item',I[c],v),
 bill:async(c,makes,ls,ops=[],activate=true)=>{ const b=(await U.hanna.create('erp_bill_of_materials',{item:I[c],makes})).id; const O={}; for(const o of ops){ const {k,...r}=o; O[k??o.name]=(await U.hanna.create('erp_bill_of_materials_operation',{bill:b,reported:true,...r})).id; } for(const [m,quantity,r={}] of ls) await U.hanna.create('erp_bill_of_materials_line',{bill:b,item:I[m],quantity,...r,...(r.operation&&{operation:O[r.operation]})}); if(activate) must(await U.hanna.act('erp_bill_of_materials','erp_activate_bill',b),'activate '+c); return b; },
 level:async(c,minimum,target,wh=MAIN)=>(await U.dana.create('erp_reorder_level',{item:I[c],warehouse:wh,minimum,target:target??minimum})).id,
 has:async(ls,wh=MAIN)=>{ const m=(await U.marcus.create('erp_stock_movement',{movement_type:'receipt',reason:'purchase',movement_date:D(0),to_warehouse:wh})).id; for(const [c,quantity,b] of ls) await U.marcus.create('erp_stock_movement_line',{stock_movement:m,item:I[c],quantity,...(b&&{batch:b})}); must(await U.marcus.act('erp_stock_movement','erp_post_movement',m),'has'); return m; },
 out:async(c,quantity,wh=MAIN,reason='scrap',b)=>{ const by=reason==='scrap'?U.dana:U.marcus; const m=(await U.marcus.create('erp_stock_movement',{movement_type:'issue',reason,movement_date:D(0),from_warehouse:wh})).id; await U.marcus.create('erp_stock_movement_line',{stock_movement:m,item:I[c],quantity,...(b&&{batch:b})}); return by.act('erp_stock_movement','erp_post_movement',m); },
 batch:async(c,no,exp)=>(await U.marcus.create('erp_batch',{batch_number:no+'-'+x,item:I[c],expires_on:D(exp)})).id,
 // sales orders: [item, quantity, {promised, wanted, wh}]
 so:async(ls,{hand,confirm=true,date=0,wh=MAIN}={})=>{ const o=(await U.owen.create('erp_sales_order',{customer:CUST,order_date:D(date),warehouse:wh,reserve_stock:hand?'by_hand':'when_confirmed'})).id; const L=[]; for(const [c,quantity,{promised,wanted,wh:lw}={}] of ls) L.push((await U.owen.create('erp_sales_order_line',{sales_order:o,item:I[c],quantity,price:0,...(promised!==undefined&&{promised_on:D(promised)}),...(wanted!==undefined&&{wanted_on:D(wanted)}),...(lw&&{warehouse:lw})})).id); if(confirm) must(await U.owen.act('erp_sales_order','erp_confirm_sales_order',o),'confirm so'); return {o,l:L}; },
 po:async(ls,{confirm=true,date=0,sup=TIMBER,wh=MAIN}={})=>{ const o=(await U.greta.create('erp_purchase_order',{supplier:sup,order_date:D(date),...(wh&&{warehouse:wh})})).id; const L=[]; for(const [c,quantity,{on,...r}={}] of ls) L.push((await U.greta.create('erp_purchase_order_line',{purchase_order:o,item:I[c]??c,quantity,...(on!==undefined&&{expected_on:D(on)}),...r})).id); if(confirm) must(await U.greta.act('erp_purchase_order','erp_confirm_purchase_order',o),'confirm po'); return {o,l:L}; },
 rq:async(ls,{submit=true}={})=>{ const o=(await U.greta.create('erp_purchase_request',{})).id; const L=[]; for(const [c,quantity,{by,wh=MAIN,...r}={}] of ls) L.push((await U.greta.create('erp_purchase_request_line',{purchase_request:o,item:I[c],quantity,warehouse:wh,...(by!==undefined&&{needed_by:D(by)}),...r})).id); if(submit) must(await U.greta.act('erp_purchase_request','erp_submit_request',o),'submit'); return {o,l:L}; },
 wo:async(c,quantity,{start,due,release=true,from=MAIN,to=MAIN,ls,bill,...r}={})=>{ const o=(await U.hanna.create('erp_work_order',{product:I[c],quantity,material_warehouse:from,product_warehouse:to,start_on:D(start),due_on:D(due),...(bill===null?{bill:null}:{}),...r})).id; for(const [m,base_quantity,v={}] of ls??[]) await U.hanna.create('erp_work_order_material',{work_order:o,item:I[m],base_quantity,...v}); if(release) must(await U.hanna.act('erp_work_order','erp_release_work_order',o),'release'); return o; },
 // what the plan says of this example's items
 sug:async(...only)=>(await q(`select g.kind,split_part(i.code,'-',1) c,g.quantity::float q,g.needed_on n,g.start_on s,g.ready_on r,g.late_by::int l,g.minimum_only m,g.waits_for w from erp_suggestion g join erp_item i on i.id=g.item where i.code like '%-'||$1 and g.status='open' order by c,g.needed_on,g.quantity`,[x])).filter(r=>!only.length||only.includes(r.c)).map(r=>`${r.kind} ${r.q} ${r.c} for ${dn(r.n)} on ${dn(r.s)}${r.w?' waits for '+r.w.replaceAll('-'+x,''):r.r&&dn(r.r)!==dn(r.n)?' ready '+dn(r.r):''}${r.l?' late '+r.l:''}${r.m?' (minimum)':''}`),
 msgs:async()=>(await q(`select m.kind,split_part(i.code,'-',1) c,m.wanted_on won,m.wanted_quantity::float wq,m.quantity::float q,m.document d,m.seen_at from erp_plan_message m join erp_item i on i.id=m.item where i.code like '%-'||$1 and m.seen_at is null order by c,m.document,m.kind`,[x])).map(r=>`${r.c} ${r.q} ${r.kind}${r.won?' '+dn(r.won):''}${r.wq!==null&&r.kind==='less_needed'?' '+r.wq:''}`),
 late:async()=>(await q(`select split_part(i.code,'-',1) c,l.quantity::float q,l.day d,l.possible_on p,l.waits_for w from erp_plan_late_line l join erp_item i on i.id=l.item where i.code like '%-'||$1 order by l.day,l.quantity`,[x])).map(r=>`${r.q} ${r.c} ${dn(r.d)} possible ${r.p?dn(r.p):'never'}${r.w?' waits for '+r.w.replaceAll('-'+x,''):''}`),
 cover:async()=>Object.fromEntries((await q(`select split_part(i.code,'-',1) c,p.cover::float v from erp_plan_item p join erp_item i on i.id=p.item where i.code like '%-'||$1 order by c`,[x])).map(r=>[r.c,r.v])),
 problems:async()=>(await q(`select split_part(i.code,'-',1) c,p.problem t from erp_plan_item p join erp_item i on i.id=p.item where i.code like '%-'||$1 and coalesce(p.problem,'')<>'' order by c`,[x])).map(r=>`${r.c}: ${r.t.replaceAll('-'+x,'')}`),
 ids:async(c,...qs)=>(await q(`select g.id,g.quantity::float q from erp_suggestion g where g.item=$1 and g.status='open' order by g.needed_on`,[I[c]])).filter(r=>!qs.length||qs.includes(r.q)).map(r=>r.id),
 pos:async(only)=>(await q(`select o.order_number no,o.status,o.id,json_agg(json_build_array(split_part(i.code,'-',1),l.quantity::float,l.unit,l.price::float,l.expected_on) order by l.line_number) ls from erp_purchase_order o join erp_purchase_order_line l on l.purchase_order=o.id join erp_item i on i.id=l.item where i.code like '%-'||$1 group by o.id order by o.order_number`,[x])),
 wos:async()=>(await q(`select o.id,split_part(i.code,'-',1) c,o.quantity::float q,o.start_on s,o.due_on d,o.status from erp_work_order o join erp_item i on i.id=o.product where i.code like '%-'||$1 order by o.order_number`,[x])),
 resv:async(l)=>Number((await q('select reserved_quantity::float r from erp_sales_order_line where id=$1',[l]))[0].r),
 }; return w; };
export const poText=(p)=>p.ls.map(l=>`${l[1]} ${l[0]} ${dn(l[4])}`).join(', ');
// buttons on ticked suggestions; one id or several go in the way the console sends them
export const ticked=(u,a,ids,params={})=>u.call('POST',`/actions/erp_suggestion/${a}`,{params:{...params,_selectedIds:ids}});
export const order=(ids,p)=>ticked(U.greta,'erp_order_suggestions',ids,p), make=(ids)=>ticked(U.hanna,'erp_make_suggestions',ids), request=(u,ids)=>ticked(u,'erp_request_suggestions',ids);
export const calculate=(u=U.greta)=>u.call('POST','/actions/erp_suggestion/erp_calculate_plan',{params:{}});
// the server's clock goes to just before a full minute, where the job looks for a run
export const setClock=(iso)=>{ if(process.env.FT){ const o=Math.round((Date.parse(iso)-Date.now())/1000); fs.writeFileSync(A+'ft/off-'+DB,(o<0?'':'+')+o+'\n'); } else fs.writeFileSync(A+'ft/now-'+DB,iso+'\n'); };
export const run=async({day}={})=>{ if(day!==undefined){ setClock(`${D(day)}T04:00:30Z`); await new Promise(r=>setTimeout(r,1200)); }
 const c=await calculate(); if(!c.ok) throw new Error('calculate '+c.message); const now=await clock(); setClock(new Date(Math.ceil((now.getTime()+1500)/6e4)*6e4-1000).toISOString());
 for(let i=0;i<300;i++){ const [r]=await q('select run_number no,status,items::int,suggestions::int,messages::int,not_planned::int np,tries::int,why_it_failed why,started_at,ended_at from erp_planning_run order by run_number desc limit 1'); if(r.status==='done'||r.status==='failed'){ say(`--- run ${r.no} on ${dn(await clock())}: ${r.status}, ${r.items} items, ${r.suggestions} suggestions, ${r.messages} messages, ${r.np} not planned${r.why?', '+r.why:''}`); return r; } await new Promise(r=>setTimeout(r,200)); } throw new Error('the run did not end'); };
export const save=(f)=>{fs.mkdirSync(A+'out/ex',{recursive:true}); fs.writeFileSync(A+'out/ex/'+f,lines.join('\n')+'\n');};
// examples side by side: where they yield, one run of the plan serves them all; yield {day:n} moves the clock first
export const drive=async(X,only)=>{ let live=Object.entries(X).filter(([k])=>!only.length||only.includes(k)).map(([k,f])=>{const t=mk(/^\d/.test(k)?'EX-05-'+k:'NEW-'+k); return {k,t,g:f(t)};}); let day;
 const step=async(x)=>{ try{const r=await x.g.next(); return r.done?null:x;}catch(e){ x.t.eq('runs through: '+e.message,false,true); return null; } };
 while(live.length){ const nx=[]; for(let i=0;i<live.length;i+=8) nx.push(...await Promise.all(live.slice(i,i+8).map(step))); live=nx.filter(Boolean); if(live.length) await run(); } };
