const login=async(email)=>{await page.goto(B+'/_console/'); await wait(1500); if(await page.getByRole('button',{name:'Sign In'}).count()){await page.getByRole('textbox',{name:'Email'}).fill(email+'@example.com'); await page.getByRole('textbox',{name:'Password'}).fill('Maple-Oak-2026'); await page.getByRole('button',{name:'Sign In'}).click(); await page.waitForURL(/\/apps\//); await wait(1000);} };
const go=(p)=>page.goto(B+'/_console/apps/app.objectstack.hoterp/'+p).then(()=>wait(2200));
const HB='erp_stock_movement';
// Enter a movement through the form that the list's button opens. lines: {item, qty, unit, batch, cost, barcode}
const pick=async(scope,label,text)=>{ const b=scope.getByRole('button',{name:label,exact:true}).or(scope.getByRole('combobox',{name:label,exact:true})).first(); for(let k=0;k<3;k++){ await b.click(); await wait(700); const sb=page.getByPlaceholder('Search...').or(page.getByPlaceholder('Search…')); if(await sb.count()) await sb.last().fill(text); else await page.keyboard.type(text); await wait(900); const o=page.getByRole('option').filter({hasText:text}).first(); if(await o.count()){ await o.click(); await wait(200); return; } console.log('  picker',label,'closed or empty, try',k+1); await shot('picker-'+k);} throw new Error('no option '+text); };
const head=async(o)=>{ await go(HB); await page.locator('button:visible').filter({hasText:'New Stock Movement'}).or(page.getByRole('button',{name:'New',exact:true})).first().click(); await wait(1200); const d=page.getByRole('dialog');
 await d.getByRole('combobox',{name:'Type'}).click(); await page.getByRole('option',{name:o.type}).click();
 if(o.reason){await d.getByRole('combobox',{name:'Reason'}).click(); await page.getByRole('option',{name:o.reason,exact:true}).click();}
 if(o.date) await d.getByRole('textbox',{name:'Date'}).first().fill(o.date);
 if(o.from) await pick(d,'From Warehouse',o.from); if(o.to) await pick(d,'To Warehouse',o.to); return d; };
const line=async(d,i,o)=>{ await d.getByRole('button',{name:'Add line'}).click(); await wait(300); const r=d.getByRole('table').last().getByRole('row').nth(i+1); const c=(n)=>r.getByRole('cell').nth(n);
 if(o.barcode) await c(1).getByRole('textbox').fill(o.barcode);
 if(o.item){ await c(2).getByRole('button').first().click(); await wait(300); await page.keyboard.type(o.item); await wait(800); await page.getByRole('option').filter({hasText:o.item}).first().click(); await wait(500);}
 await c(3).getByRole('spinbutton').fill(String(o.qty)); if(o.unit) {await c(4).getByRole('textbox').fill(o.unit); await page.keyboard.press('Tab');}
 if(o.batch){ await c(5).getByRole('button').first().click(); await wait(300); await page.keyboard.type(o.batch); await wait(800); await page.getByRole('option').filter({hasText:o.batch}).first().click(); await wait(300);} if(o.cost) await c(6).getByRole('spinbutton').fill(String(o.cost)); };
const toast=async()=>{const t=[]; for(let i=0;i<12;i++){ await wait(250); for(const x of await page.locator('[data-sonner-toast]').allInnerTexts()) if(!t.includes(x)) t.push(x);} return t.join(' || ').replace(/\n/g,' ');};
const save=async(d)=>{ await d.getByRole('button',{name:/^(Create|Save|Update)( Changes)?$/}).click(); const t=await toast(); console.log('  save:',t); return t;};
const press=async(name,dlg=true)=>{ const pb=page.getByRole('button',{name,exact:true}).first(); if(await pb.count()&&await pb.isVisible()) await pb.click(); else { await page.getByRole('button',{name:/More/}).last().click(); await wait(500); await page.getByRole('menuitem',{name,exact:true}).click(); } await wait(600); if(dlg){ const c=page.getByRole('alertdialog').or(page.getByRole('dialog')).last(); await c.getByRole('button',{name:new RegExp('^('+name+'|Confirm)$')}).click(); } const t=await toast(); console.log('  '+name+':',t); return t;};

const text=(s)=>s.replace(/\n*\t\n*/g,' | ').replace(/( \| Add calculation|\nAdd calculation)+/g,'').replace(/\n{2,}/g,'\n').replace(/^/gm,'    ');
const main=async(t,n=2500)=>{console.log('\n--- '+t+'\n'+text(await page.locator('main').innerText()).slice(0,n));};
const tab=async(n)=>{await page.getByRole('tab',{name:n}).click(); await wait(1500); console.log('  tab '+n+': '+text(await page.getByRole('tabpanel').last().innerText()).replace(/\n\s*/g,' / ').slice(0,900));};
const open=async(o,id)=>{await go(o+'/record/'+id);};
const {Client}=require('/home/user/acc/hoterp/node_modules/pg'); const sql=async(q)=>{const c=new Client('postgres://objectstack:x@localhost:5433/'+(process.env.DB||'n')+''); await c.connect(); const r=(await c.query(q)).rows; await c.end(); return r;}; const id=async(o,f,v)=>(await sql(`select id from ${o} where ${f}='${v}'`))[0].id; const last=async(o,f)=>(await sql(`select id,${f} n from ${o} order by created_at desc limit 1`))[0];
