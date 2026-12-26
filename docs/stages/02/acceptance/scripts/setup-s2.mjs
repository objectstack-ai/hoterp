import {site,PASS} from './lib.mjs'; import fs from 'node:fs'; const [,,O,DB]=process.argv; const s=site(O,DB);
for(let i=0;i<60;i++){ if(await fetch(O+'/api/v1/health').then(r=>r.ok,()=>false)) break; await new Promise(r=>setTimeout(r,1000)); }
const r=await s.raw(null,'POST','/auth/sign-up/email',{email:'olive.grant@example.com',password:PASS,name:'Olive Grant'}); console.log('owner',r.ok,r.message??'');
const o=await s.as('olive.grant'); const [{organization_id:org}]=await s.sql("select organization_id from sys_member limit 1");
const tz=await o.call('PUT','/settings/localization',{timezone:'America/New_York'}); for(const b of [{timezone:'America/New_York'},{currency:'USD'}]){const r=await fetch(O+'/api/settings/localization',{method:'PUT',headers:{'content-type':'application/json',origin:O,authorization:'Bearer '+o.tok},body:JSON.stringify(b)}); console.log('setting',r.status);}
const pos={'cody.marsh':['erp_stock_clerk'],'cleo.finch':['erp_stock_clerk'],'martin.voss':['erp_stock_manager'],'mona.reed':['erp_stock_manager'],'keira.lund':['erp_master_data'],'evan.park':[],'sam.costa':['erp_stock_clerk','erp_sees_costs'],'sara.lane':['erp_sales'],'sven.holt':['erp_sales'],'paul.wick':['erp_purchasing'],'pia.moss':['erp_purchasing'],'ada.reyes':['erp_administrator']};
for(const [n,sets] of Object.entries(pos)){ const c=await o.call('POST','/auth/admin/create-user',{email:n+'@example.com',name:n.split('.').map(x=>x[0].toUpperCase()+x.slice(1)).join(' '),password:PASS,mustChangePassword:false}); if(!c.ok) console.log(n,c.raw);
 const [{id}]=await s.sql(`select id from sys_user where email='${n}@example.com'`);
 for(const p of sets){ const a=await o.call('POST','/data/sys_user_position',{user_id:id,position:p}); if(!a.ok) console.log(n,p,a.raw); } }
