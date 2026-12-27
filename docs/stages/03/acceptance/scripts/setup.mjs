// setup.mjs <port> <db> : the owner, the time zone, the currency, and the people with their positions. CROWD=40 adds forty accountants and others
import {site,PASS} from './lib.mjs'; const [,,port,db]=process.argv; const s=site(port,db);
const r=await s.raw(null,'POST','/auth/sign-up/email',{email:'olive.grant@example.com',password:PASS,name:'Olive Grant'}); console.log('owner',r.ok,r.message??'');
const o=await s.as('olive.grant'); for(const b of [{timezone:'UTC'},{currency:'USD'}]){const r=await fetch(s.origin+'/api/settings/localization',{method:'PUT',headers:{'content-type':'application/json',origin:s.origin,authorization:'Bearer '+o.tok},body:JSON.stringify(b)}); console.log('setting',r.status);}
const pos={'anna.berg':['erp_accounts'],'mark.stone':['erp_accounts_manager'],'cody.marsh':['erp_stock_clerk'],'martin.voss':['erp_stock_manager'],'keira.lund':['erp_master_data'],'sara.lane':['erp_sales'],'paul.wick':['erp_purchasing'],'ada.reyes':['erp_administrator'],'evan.park':[],'petra.lind':['erp_production']};
for(let i=1;i<=Number(process.env.CROWD??0);i++) pos[`crowd${i}.acc`]=['erp_accounts'];
await Promise.all(Object.entries(pos).map(async([n,sets])=>{ const c=await o.call('POST','/auth/admin/create-user',{email:n+'@example.com',name:n.split('.').map(x=>x[0].toUpperCase()+x.slice(1)).join(' '),password:PASS,mustChangePassword:false}); if(!c.ok) console.log(n,c.raw);
 const [{id}]=await s.sql(`select id from sys_user where email='${n}@example.com'`);
 for(const p of sets){ const a=await o.call('POST','/data/sys_user_position',{user_id:id,position:p}); if(!a.ok) console.log(n,p,a.raw); } }));
