// The screens of 6E-2 in Simplified Chinese, beside src/docs/erp_maintenance_meters.zh-Hans.md. zh2.cjs <machine> <plan> <job>
const {open,close,wait}=require('./ui.cjs'); const [,,e,p,j]=process.argv; (async()=>{ const s=await open('dana.whitfield',{port:8083,locale:'zh-CN'}); const x=s.page; const say=(h,t)=>console.log('\n## '+h+'\n'+t.replace(/\n+/g,' | ').slice(0,1100));
 const act=async(name)=>{const m=x.locator('main'); const b=m.getByRole('button',{name,exact:true}).first(); await wait(400); if(await b.count()&&await b.isVisible()) await b.click(); else { await m.getByRole('button',{name:/^(更多|更多操作|More)$/}).first().click(); await wait(400); say('更多',(await x.getByRole('menuitem').allInnerTexts()).join(' · ')); await x.getByRole('menuitem',{name,exact:true}).click(); } await wait(700); say('dialog '+name,await x.getByRole('dialog').or(x.getByRole('alertdialog')).last().innerText()); await s.shot('zh-'+name); };
 const st=async(n,f)=>{try{await f()}catch(er){console.log('FAILED',n,er.message.split('\n')[0])}};
 await st('overview',async()=>{await s.go('dashboard/erp_maintenance_home',3000); say('overview',await s.text());});
 await st('machine',async()=>{await s.go('erp_equipment/record/'+e,2500); say('machine',await s.text()); await s.shot('zh-machine'); await act('登记读数');});
 await st('bad reading',async()=>{ await x.getByRole('dialog').last().getByRole('spinbutton').first().fill('1'); await x.getByRole('dialog').last().getByRole('button',{name:'保存',exact:true}).click(); say('refusal',await s.toast()); });
 await st('replace',async()=>{await s.go('erp_equipment/record/'+e,2000); await act('更换表计');});
 await st('plan',async()=>{await s.go('erp_maintenance_plan/record/'+p,2500); say('plan',await s.text()); await s.shot('zh-plan'); await act('复制到其他设备');});
 await st('job',async()=>{await s.go('erp_maintenance_job/record/'+j,2500); say('job',await s.text()); await act('完成');});
 await close(); process.exit(0); })();
