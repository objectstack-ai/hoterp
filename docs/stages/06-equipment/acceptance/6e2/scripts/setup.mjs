// setup.mjs <port> <db> [zone] : the owner registers, the people get their accounts and positions, the parts and the machines of examples.md
import {site,PASS} from './lib.mjs'; const [,,port,db,zone='UTC']=process.argv; const s=site(port,db);
const r=await s.raw(null,'POST','/auth/sign-up/email',{email:'olive.grant@example.com',password:PASS,name:'Olive Grant'}); console.log('owner',r.ok,r.message??'');
const o=await s.as('olive.grant'); const tz=await fetch(s.origin+'/api/settings/localization',{method:'PUT',headers:{'content-type':'application/json',origin:s.origin,authorization:'Bearer '+o.tok},body:JSON.stringify({timezone:zone})}); console.log('zone',tz.status);
const pos={'dana.whitfield':['erp_maintenance_manager'],'mira.holt':['erp_maintenance_manager'],'priya.nair':['erp_technician'],'theo.banks':['erp_technician'],'marcus.reyes':['erp_stock_clerk'],'martin.voss':['erp_stock_manager'],'keira.lund':['erp_master_data'],'evan.park':[],'ella.stone':[],'adam.quill':['erp_administrator']};
for(const [n,sets] of Object.entries(pos)){ const c=await o.call('POST','/auth/admin/create-user',{email:n+'@example.com',name:n.split('.').map(x=>x[0].toUpperCase()+x.slice(1)).join(' '),password:PASS,mustChangePassword:false}); if(!c.ok) console.log(n,c.raw);
 const [{id}]=await s.sql(`select id from sys_user where email='${n}@example.com'`);
 for(const p of sets){ const a=await o.call('POST','/data/sys_user_position',{user_id:id,position:p}); if(!a.ok) console.log(n,p,a.raw); } }
