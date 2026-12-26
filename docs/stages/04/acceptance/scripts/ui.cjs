// node ui.cjs <profile> <script-file>  : runs an async function body with page, shot, snap, B
const { chromium, devices } = require('playwright'); const fs=require('fs');
(async()=>{ const [,,profile,file]=process.argv; const phone=profile.endsWith('-phone');
 const opts=phone?(({defaultBrowserType,...p})=>p)(devices['iPhone 13']):{viewport:{width:1360,height:860}};
 const ctx=await chromium.launchPersistentContext('/home/claude/acc/profiles/'+profile.replace('-phone',''),{headless:true,acceptDownloads:true,...(process.env.ZONE&&{timezoneId:process.env.ZONE}),...(process.env.LOC&&{locale:process.env.LOC}),...opts});
 const page=ctx.pages()[0]||await ctx.newPage(); page.setDefaultTimeout(10000);
 const B=process.env.B||'http://localhost:8080';
 const shot=(n)=>page.screenshot({path:`/home/claude/acc/shots/${n}.png`});
 const snap=async(sel='body')=>console.log((await page.locator(sel).first().ariaSnapshot()).slice(0,+process.env.N||5000));
 const wait=(ms)=>page.waitForTimeout(ms);
 try{ const f=new (Object.getPrototypeOf(async function(){}).constructor)('page','ctx','shot','snap','wait','B','require',fs.readFileSync(file,'utf8')); await f(page,ctx,shot,snap,wait,B,require);}catch(e){console.log('ERR',e.message.slice(0,1500)); await shot('error-'+profile); console.log(page.url());}
 await ctx.close(); process.exit(0);})();
