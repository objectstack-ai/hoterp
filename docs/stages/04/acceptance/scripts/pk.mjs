// What the examples of production share, on top of or.mjs. Everything is done over the API as the person who does the work; what is compared is read from the database.
export * from './or.mjs'; import {s,U,D,uniq,check,say,item,unit,batch,wh,rec,on,done,refused,share} from './or.mjs';
const N=(x)=>x===null||x===undefined?null:Number(x); const rows=(q)=>s.sql(q);
let EX=''; export const ex=(n)=>{EX=n; say('\n'+n);};
const must=(r,w)=>{ if(!r.ok) throw new Error(`${w}: ${r.status} ${r.code} ${r.message??r.raw}`); return r; };
export const msgOf=(r)=>r.ok?(r.data?.message??r.data?.result?.message??JSON.stringify(r.data)):(r.message??r.raw);
export const told=(w,r)=>say('      '+w+' "'+String(msgOf(r)).replace(/\n/g,' / ').slice(0,900)+'"');
export const names=(w,r,...ws)=>{const t=typeof r==='string'?r:JSON.stringify(r.ok?r.data:r.message??r.raw); check(w+' names '+ws.join(', '),ws.map(x=>t.includes(x)),ws.map(()=>true)); told('says',r);};
const B='erp_bill_of_materials', W='erp_work_order', MI='erp_material_issue', PR='erp_production_report';
export const center=async(name,v={})=>(await U.prod.create('erp_work_center',{code:name.toUpperCase().slice(0,6)+'-'+uniq(),name,active:true,...v})).id;
// lines: [item, quantity, {unit, waste, how, op}], ops: [number, name, {reported, setup, min, wc}]
export const bom=async(product,lines,ops=[],{makes=1,more,activate=true,u=U.prod}={})=>{ const b=await u.create(B,{item:product.id,makes,...(more!==undefined&&{may_exceed_percent:more})}); const oi={};
 for(const [no,name,o={}] of ops) oi[no]=(await u.create(B+'_operation',{bill:b.id,operation_number:no,name,reported:o.reported??true,setup_minutes:o.setup??0,minutes:o.min??0,...(o.wc&&{work_center:o.wc})})).id;
 const l=[]; for(const [it,q,o={}] of lines) l.push((await u.create(B+'_line',{bill:b.id,item:it.id,quantity:q,...(o.unit&&{unit:o.unit}),...(o.waste!==undefined&&{waste_percent:o.waste}),...(o.how&&{how_taken:o.how}),...(o.op&&{operation:oi[o.op]})})).id);
 const r={id:b.id,l,ops:oi}; if(activate) must(await act(r.id),'activate'); return r; };
export const act=(id,u=U.prod)=>u.act(B,'erp_activate_bill',id); export const newVersion=async(id,u=U.prod)=>{const r=must(await u.act(B,'erp_new_bill_version',id),'new version'); return {...r,id:(await rows(`select id from ${B} where item=(select item from ${B} where id='${id}') order by version desc limit 1`))[0].id};};
export const billLines=(id)=>rows(`select l.id,l.item,i.name,l.quantity::float q,l.base_quantity::float b from ${B}_line l join erp_item i on i.id=l.item where bill='${id}' order by line_number`);
export const bill=async(id)=>(await rows(`select status,version,makes::float makes from ${B} where id='${id}'`))[0];
const w=(name)=>(o,p={},u=U.prod)=>u.act(W,name,o.id??o,p);
export const W_={release:w('erp_release_work_order'),reopen:w('erp_reopen_work_order'),finish:w('erp_finish_work_order'),cancel:w('erp_cancel_work_order'),dates:w('erp_change_work_order_dates'),load:w('erp_load_bill'),copy:w('erp_copy_work_order'),check:w('erp_check_materials'),reserve:w('erp_reserve_materials'),free:w('erp_free_materials'),make:w('erp_make_missing_materials'),request:w('erp_request_missing_materials')};
export const issue=(o,u=U.clerk)=>u.act(W,'erp_issue_materials',o.id??o,{}); export const giveBack=(o,u=U.clerk)=>u.act(W,'erp_return_materials',o.id??o,{});
// mats: [item, quantity, {waste, how, op, wh}], ops as above. release: true releases
export const wo=async(product,q,MAIN,{h={},mats=[],ops=[],release=true,u=U.prod}={})=>{ const o=await u.create(W,{product:product.id,quantity:q,material_warehouse:MAIN,product_warehouse:MAIN,...h}); const oi={};
 for(const [no,name,x={}] of ops) oi[no]=(await u.create(W+'_operation',{work_order:o.id,operation_number:no,name,reported:x.reported??true,setup_minutes:x.setup??0,minutes:x.min??0,...(x.wc&&{work_center:x.wc})})).id;
 for(const [it,qq,x={}] of mats) await u.create(W+'_material',{work_order:o.id,item:it.id,base_quantity:qq,...(x.waste!==undefined&&{waste_percent:x.waste}),...(x.how&&{how_taken:x.how}),...(x.op&&{operation:oi[x.op]}),...(x.wh&&{warehouse:x.wh})});
 const r={id:o.id}; r.no=(await rows(`select order_number n from ${W} where id='${o.id}'`))[0].n; if(release){ r.rel=must(await W_.release(r,{},u),'release'); } return r; };
export const addMat=(o,it,q,x={},u=U.prod)=>u.call('POST','/data/'+W+'_material',{work_order:o.id,item:it.id,base_quantity:q,...(x.waste!==undefined&&{waste_percent:x.waste}),...(x.how&&{how_taken:x.how}),...(x.op&&{operation:x.op}),...(x.wh&&{warehouse:x.wh})});
export const addOp=(o,no,name,x={},u=U.prod)=>u.call('POST','/data/'+W+'_operation',{work_order:o.id,operation_number:no,name,...x});
export const ops=(o)=>rows(`select * from ${W}_operation where work_order='${o.id??o}' order by operation_number`);
export const mats=(o)=>rows(`select m.*,i.name iname from ${W}_material m join erp_item i on i.id=m.item where work_order='${o.id??o}' order by line_number`);
export const head=async(o)=>{const r=(await rows(`select * from ${W} where id='${o.id??o}'`))[0]; return r&&{...r,q:N(r.quantity),made:N(r.made_quantity),open:N(r.open_quantity),to:N(r.to_make_quantity),rev:N(r.revision),due:r.due_on&&new Date(r.due_on).toISOString().slice(0,10),start:r.start_on&&new Date(r.start_on).toISOString().slice(0,10)};};
export const op=async(o,no)=>{const r=(await ops(o)).find(x=>N(x.operation_number)===no); if(!r) throw new Error('no operation '+no); return r;}; export const mat=async(o,it,i=0)=>(await mats(o)).filter(m=>m.item===it.id)[i];
const F={req:'required_quantity',plan:'planned_quantity',iss:'issued_quantity',ret:'returned_quantity',taken:'taken_quantity',used:'used_quantity',owed:'owed_quantity',need:'still_needed_quantity',res:'reserved_quantity',more:'more_than_planned_quantity'};
export const M=async(o,it,keys,i=0)=>{const m=await mat(o,it,i); return keys.split(' ').map(k=>N(m?.[F[k]]));};
export const P=async(o,no)=>{const x=await op(o,no); return {ready:N(x.ready_quantity),left:N(x.left_to_do_quantity),good:N(x.good_quantity),scrap:N(x.scrapped_quantity),min:N(x.minutes_reported)};};
// a report by the button; r: number of good pieces, or {good,scrap,...}
const par=(r)=>{const x=typeof r==='number'?{good:r}:r; return {...(x.good!==undefined&&{good_quantity:x.good}),...(x.scrap!==undefined&&{scrapped_quantity:x.scrap}),...((x.scrap||x.reason)&&x.reason!==null&&{scrap_reason:x.reason??'work'}),...(x.min!==undefined&&{minutes:x.min}),...(x.batch&&{batch_number:x.batch}),...(x.anyway&&{report_anyway:true})};};
export const rep=async(o,no,r,u=U.shop)=>{const x=await op(o,no); const a=await u.act(W+'_operation','erp_report_operation',x.id,par(r)); const l=a.ok?(await rows(`select id from ${PR} where operation='${x.id}' and person='${await uid(u)}' and status='posted' order by posted_at desc limit 1`))[0]?.id:undefined; return {...a,id:l};};
const ids={}; const uid=async(u)=>ids[u.email]??=(await rows(`select id from sys_user where email='${u.email}'`))[0].id;
// a report entered as a document, which has a date
export const repDoc=async(o,no,r,date,u=U.shop)=>{const x=await op(o,no); const c=await u.call('POST','/data/'+PR,{work_order:o.id,operation:x.id,report_date:date,...par(r)}); if(!c.ok) return {...c,at:'save'}; const id=(c.data.record??c.data).id; return {...await u.act(PR,'erp_post_production_report',id),id};};
export const revRep=(r,u=U.prod,p={})=>u.act(PR,'erp_reverse_production_report',r.id??r,p);
export const start=async(o,no,u=U.shop)=>u.act(W+'_operation','erp_start_operation',(await op(o,no)).id,{});
export const startedOf=async(o,no,u)=>rows(`select id from ${PR} where status='draft' and operation='${(await op(o,no)).id}' and person='${await uid(u)}'`);
// issues and returns by hand; lines: [item or null, quantity, {batch, unit, mat}]
export const miDraft=async(o,kind,MAIN,lines,{date=D(0),u=U.clerk}={})=>{const d=await u.call('POST','/data/'+MI,{kind,work_order:o.id??o,issue_date:date,warehouse:MAIN}); if(!d.ok) return {...d,at:'save'}; const id=(d.data.record??d.data).id; for(const [it,q,x={}] of lines){const l=await u.call('POST','/data/'+MI+'_line',{material_issue:id,...(it&&{item:it.id}),quantity:q,...(x.batch&&{batch:x.batch}),...(x.unit&&{unit:x.unit}),...(x.mat&&{material:x.mat})}); if(!l.ok) return {...l,id,at:'line'};} return {ok:true,id};};
export const postMi=(d,u=U.clerk)=>u.act(MI,'erp_post_material_issue',d.id??d,{}); export const fill=(d,u=U.clerk)=>u.act(MI,'erp_fill_in_issue_batches',d.id??d,{});
export const mi=async(o,kind,MAIN,lines,x={})=>{const d=await miDraft(o,kind,MAIN,lines,x); if(!d.ok) return d; return {...await postMi(d,x.u),id:d.id};};
export const give=(o,MAIN,lines,x)=>mi(o,'issue',MAIN,lines,x); export const back=(o,MAIN,lines,x)=>mi(o,'return',MAIN,lines,x);
export const revMi=(d,u=U.man,p={})=>u.act(MI,'erp_reverse_material_issue',d.id??d,p);
export const miDrafts=async(o,kind='issue')=>{const ds=await rows(`select id,warehouse,issue_number no from ${MI} where work_order='${o.id??o}' and kind='${kind}' and status='draft' order by created_at,issue_number`); for(const d of ds) d.l=(await rows(`select l.id,i.name,l.item,b.batch_number b,l.quantity::float q,l.material m from ${MI}_line l left join erp_item i on i.id=l.item left join erp_batch b on b.id=l.batch where material_issue='${d.id}' order by line_number`)); return ds;};
export const lines=(d)=>d?.l.map(x=>[x.name,x.b,x.q])??[];
export const woDrafts=(it)=>rows(`select id,order_number no,quantity::float q,due_on::text due,start_on::text st,sales_order_line sl,work_order_material wm,material_warehouse mw,product_warehouse pw from ${W} where product='${it.id}' and status='draft' order by order_number`);
export const reqDrafts=(it)=>rows(`select r.id,r.request_number no,l.quantity::float q,l.sales_order_line sl,l.work_order_material wm from erp_purchase_request_line l join erp_purchase_request r on r.id=l.purchase_request where l.item='${it.id}' and r.status='draft' order by r.request_number`);
export const poDrafts=(it)=>rows(`select o.id,l.quantity::float q from erp_purchase_order_line l join erp_purchase_order o on o.id=l.purchase_order where l.item='${it.id}' and o.status='draft'`);
export const batchRow=async(it,no)=>(await rows(`select id,made_on::text made,expires_on::text expires from erp_batch where item='${it.id}' and batch_number='${no}'`))[0]; export const batches=(it)=>rows(`select batch_number no from erp_batch where item='${it.id}' order by 1`);
// reserved for anybody and free, worked out here from the balances, the order lines and the materials
export const free=async(it,W0)=>{const [{h}]=await rows(`select coalesce(sum(b.on_hand),0)::float h from erp_stock_balance b left join erp_batch x on x.id=b.batch where b.item='${it.id}' and b.warehouse='${W0}' and (x.expires_on is null or x.expires_on>='${D(0)}')`); const [{r}]=await rows(`select (select coalesce(sum(reserved_quantity),0) from erp_sales_order_line where item='${it.id}' and warehouse='${W0}')::float+(select coalesce(sum(reserved_quantity),0) from erp_work_order_material where item='${it.id}' and warehouse='${W0}')::float r`); return {usable:h,reserved:r,free:+(h-r).toFixed(5)};};
export const setMat=async(o,it,v,u=U.prod)=>u.patch(W+'_material',(await mat(o,it)).id,v); export const setWo=(o,v,u=U.prod)=>u.patch(W,o.id,v);
export const again=async(o,v={})=>{must(await W_.reopen(o),'reopen'); if(Object.keys(v).length) must(await setWo(o,v),'change'); return W_.release(o);};
// The world of examples.md
export const world=async({full=false,shop=0}={})=>{ const {MAIN,SHOP}=await wh(); const it={}; for(const [k,un,dec,bt,x] of [['DESK','H87',0,false],['TOP','H87',0,false],['LEG','H87',0,false],['BOARD','H87',0,false],['SCREW','H87',0,false],['OIL','LTR',3,false],['GLUE','KGM',3,true],['PANEL','H87',0,true],['PAINT','LTR',3,true,{shelf_life_days:90}]]) it[k]=await item(k,un,dec,bt,x);
 it.box=await unit(it.SCREW,'XBX',200); it.pail=await unit(it.GLUE,'XBX',2.5); const x={MAIN,SHOP,...it};
 x.saw=await center('Bench'); x.chk=await center('Test');
 x.bill=await bom(it.DESK,[[it.TOP,1],[it.LEG,4],[it.SCREW,16,{waste:5}],[it.GLUE,0.05]],[[10,'Assemble',{setup:5,min:12,wc:x.saw}],[20,'Check',{min:3,wc:x.chk}]],{more:0});
 x.L1=await batch(it.GLUE,'L1',D(30)); if(full) await x.has?.(); x.has=async(m)=>{for(const [k,q] of Object.entries(m)) must(await rec(U.clerk,MAIN,D(0),[[it[k],q,undefined,k==='GLUE'?x.L1:undefined]]),'receipt '+k);};
 if(full) await x.has({TOP:1000,LEG:1000,SCREW:1000,GLUE:100,...(typeof full==='object'?full:{})}); x.order=(q,o={})=>wo(it.DESK,q,MAIN,o); x.on=(k,wx=MAIN,b)=>on(it[k],wx,b); return x; };
export const run=async(list)=>{ const only=process.argv.slice(2); let q=list.filter(([n])=>!only.length||only.includes(n)); for(const [n,f] of q){ ex(n); try{ await f(); }catch(e){ check(n+' ran to its end',String(e.message).slice(0,400),'yes'); } } };
