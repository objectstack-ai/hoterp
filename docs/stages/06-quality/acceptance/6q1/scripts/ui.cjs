// browser helpers: const s=await open('dana.whitfield',{phone,zone,port}) ; s.go(path), s.shot(name), s.press(button,{field:value})
const {chromium,devices}=require('playwright'); const fs=require('fs'); let br;
const wait=(ms)=>new Promise(r=>setTimeout(r,ms));
exports.wait=wait; exports.close=async()=>{await br?.close(); br=null;};
exports.open=async(user,{phone=false,port=8101,zone='UTC',locale='en-US',pass='Maple-Oak-2026',email}={})=>{ br??=await chromium.launch(); const {defaultBrowserType,...ip}=devices['iPhone 13']; const ctx=await br.newContext({...(phone?ip:{viewport:{width:1440,height:900}}),timezoneId:zone,locale,acceptDownloads:true}); const page=await ctx.newPage(); page.setDefaultTimeout(6000); const B='http://localhost:'+port; const errors=[]; page.on('pageerror',e=>errors.push(e.message.slice(0,200)));
 await page.goto(B+'/_console/'); await page.locator('input[type=email]').fill(email??user+'@example.com'); await page.locator('input[type=password]').fill(pass); await page.keyboard.press('Enter'); await page.waitForURL(/\/apps\//,{timeout:40000}).catch(()=>page.waitForURL(/\/apps\//,{timeout:40000,waitUntil:'commit'})); await wait(1500);
 const A=B+'/_console/apps/app.objectstack.hoterp/'; const s={page,ctx,errors,B,phone,wait};
 s.go=async(p,ms=1800)=>{ await page.goto(p.startsWith('/')?B+p:A+p); await page.waitForLoadState('networkidle',{timeout:15000}).catch(()=>{}); await wait(ms/2); };
 s.shot=async(n,o={})=>{ await page.screenshot({path:'/home/claude/acc/shots/'+n+'.png',...o}); };
 s.text=async(sel='main')=>(await page.locator(sel).first().innerText()).replace(/\n{2,}/g,'\n');
 s.snap=async(sel='body',n=5000)=>(await page.locator(sel).last().ariaSnapshot()).slice(0,n);
 s.toast=async()=>{ const t=[]; for(let i=0;i<40;i++){ await wait(150); for(const x of await page.locator('[data-sonner-toast]').allInnerTexts()) if(x.trim()&&!t.includes(x)) t.push(x); if(t.length&&i>4) break; } return t.join(' || ').replace(/\n+/g,' '); };
 return s; };
