// setup.mjs <port> <db> [zone] : the owner registers, the people get their accounts and positions
import {site,PASS} from './lib.mjs'; const [,,port,db,zone='UTC']=process.argv; const s=site(port,db);
const r=await s.raw(null,'POST','/auth/sign-up/email',{email:'olive.grant@example.com',password:PASS,name:'Olive Grant'}); console.log('owner',r.ok,r.message??'');
const o=await s.as('olive.grant'); const tz=await fetch(s.origin+'/api/settings/localization',{method:'PUT',headers:{'content-type':'application/json',origin:s.origin,authorization:'Bearer '+o.tok},body:JSON.stringify({timezone:zone,currency:'USD'})}); console.log('zone',tz.status);
export const pos={'greta.lindholm':['erp_purchasing'],'hanna.brandt':['erp_production'],'marcus.reyes':['erp_stock_clerk'],'dana.whitfield':['erp_stock_manager'],'owen.castellano':['erp_sales'],'tom.alder':['erp_shop_floor'],'fay.moreno':['erp_fetches_materials'],'priya.nair':['erp_master_data'],'adam.quill':['erp_administrator'],'evan.park':[]};
for(const [n,sets] of Object.entries(pos)){ const c=await o.call('POST','/auth/admin/create-user',{email:n+'@example.com',name:n.split('.').map(x=>x[0].toUpperCase()+x.slice(1)).join(' '),password:PASS,mustChangePassword:false}); if(!c.ok) console.log(n,c.raw);
 const [{id}]=await s.sql(`select id from sys_user where email='${n}@example.com'`);
 for(const p of sets){ const a=await o.call('POST','/data/sys_user_position',{user_id:id,position:p}); if(!a.ok) console.log(n,p,a.raw); } }
process.exit(0);
