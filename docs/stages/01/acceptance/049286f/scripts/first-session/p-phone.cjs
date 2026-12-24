module.exports=async({page,T,shot,step,go,btns,items,wait,sql,B,ph,ctx})=>{ await go(''); await shot('phone-home'); console.log('buttons at Home:',await btns()); 
await step('bottom',async()=>{ console.log('bottom:',(await page.locator('nav').last().innerText()).replace(/\s*\n\s*/g,' | ')); });
await step('open',async()=>{ await page.goto(B+'/_console/apps/app.objectstack.hoterp'); await wait(3500); await shot('phone-open'); await T('HotERP opened on a phone',500); });
await step('account',async()=>{ await page.getByRole('button',{name:/Account menu|Cody/}).last().click(); await wait(800); console.log('circle:',await items()); await shot('phone-account'); await page.keyboard.press('Escape'); });
await step('bell',async()=>{ await page.getByRole('link',{name:/Notifications/}).or(page.getByRole('button',{name:/Notifications/})).last().click(); await wait(2000); await T('notifications',500); await shot('phone-bell'); }); };
