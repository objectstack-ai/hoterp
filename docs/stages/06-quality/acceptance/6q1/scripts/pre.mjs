import fs from 'node:fs'; import * as K from './k1.mjs'; const {U,s,wh,plan,item,put,start,finish,holdOf}=K;
const w=await wh(),L=await plan({},[{what:'Clean',kind:'yes_or_no'}]),x=await item('PANEL',{received:L}),sup=await K.supplier();
const mk=async()=>{const r=await K.buy(w,[[x,10]],sup); return (await K.insp(r.id))[0].id;}; const a=await mk(),b=await mk(); await start(b); const row=(await K.checks(b))[0].id; const h=(await (async()=>{await K.fill(b);await finish(b,4);return holdOf(b)})()).id;
for(const [o,i] of [['erp_inspection',a],['erp_hold',h]]) {const r=await U.olive.del(o,i); console.log('old build, owner deletes',o,r.ok,r.status,r.message);}
console.log(await K.st(w,x)); console.log(await s.sql(`select id,object_name,record_id from sys_recycle_bin where record_id=any($1)`,[[a,h]]).catch(e=>e.message));
fs.writeFileSync('/tmp/pre.json',JSON.stringify({w,x,a,h,sup,L})); process.exit(0);
