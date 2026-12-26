// A clock that can be told to jump: it stands at the time in the file and goes on from there; timers of more than five seconds follow it.
const fs=require('fs'); const f='/home/claude/acc/ft/now-'+process.env.YEAR; const R=Date; const read=()=>{try{return fs.readFileSync(f,'utf8').trim()}catch{return ''}}; let s=read(); let off=s?R.parse(s)-R.now():0; setInterval(()=>{const n=read(); if(n&&n!==s){s=n; off=R.parse(n)-R.now();}},100).unref();
class D extends R{ constructor(...a){ a.length?super(...a):super(R.now()+off); } static now(){ return R.now()+off; } } globalThis.Date=D;
const st=globalThis.setTimeout, ct=globalThis.clearTimeout; const long=new WeakMap();
globalThis.setTimeout=function(fn,ms,...a){ if(!(ms>5000)) return st(fn,ms,...a); const due=D.now()+ms; const h=st(()=>{},2147483000); const t=setInterval(()=>{ if(D.now()>=due){ clearInterval(t); ct(h); fn(...a); } },200); t.unref(); long.set(h,t); return h; };
globalThis.clearTimeout=function(h){ if(h&&typeof h==='object'&&long.has(h)){ clearInterval(long.get(h)); } return ct(h); };
