// phone, technician Marcus in the demo company (stock clerk and technician)
const {open,close,wait}=require('./ui.cjs'); (async()=>{ const s=await open('marcus.reyes',{port:4002,pass:'admin123',phone:true}); const p=s.page; const T=async(n,f)=>{ try{ console.log('\n## '+n); await f(); }catch(e){ console.log('FAILED',e.message.split('\n')[0]); } await s.shot('ph-'+n.replace(/\W+/g,'-')); }; const txt=async(k=700)=>console.log((await s.text('body')).replace(/\n+/g,' | ').slice(0,k));
 await T('opens',async()=>{ await s.go('',5000); console.log(p.url()); await txt(300); });
 await T('my jobs',async()=>{ await s.go('erp_maintenance_job/view/mine',4000); await txt(); });
 await T('calendar',async()=>{ await s.go('erp_maintenance_job/view/calendar',4000); await txt(300); });
 await T('calendar day',async()=>{ await p.getByRole('combobox').first().click(); await wait(400); await p.getByRole('option',{name:'Day'}).click(); await wait(1500); await txt(400); });
 await T('coming up',async()=>{ await s.go('erp_maintenance_plan/view/coming_up',4000); await txt(); });
 await T('equipment',async()=>{ await s.go('erp_equipment',4000); await txt(); });
 await T('machine',async()=>{ await p.getByText('Delivery Van').first().click(); await wait(3000); await txt(1000); });
 await T('report a fault',async()=>{ await p.getByRole('button',{name:'Report a Fault'}).first().click(); await wait(1200); await txt(2000); });
 await T('overview',async()=>{ await s.go('dashboard/erp_maintenance_home',4000); await txt(300); });
 await T('report',async()=>{ await s.go('report/erp_standstills_by_month',4000); await txt(400); });
 await T('job',async()=>{ const id=await p.evaluate(async()=>{const r=await (await fetch('/api/v1/data/erp_maintenance_job?limit=100')).json(); return (r.data?.records??r.records).find(x=>x.job_number==='MJ-000035').id;}); await s.go('erp_maintenance_job/record/'+id,4000); await txt(1000); });
 await T('job edit',async()=>{ const b=p.getByRole('button',{name:'Edit',exact:true}).first(); if(!await b.count()||!await b.isVisible()){ await p.getByRole('button',{name:/^(More|More actions)$/}).first().click(); await wait(500); console.log((await p.getByRole('menuitem').allInnerTexts()).join(' | ')); await s.shot('ph-job-menu'); await p.getByRole('menuitem',{name:'Edit'}).click(); } else await b.click(); await wait(3500); await txt(1500); });
 console.log('page errors',s.errors); await close(); process.exit(0)})().catch(e=>{console.log(e.message);process.exit(1)});
