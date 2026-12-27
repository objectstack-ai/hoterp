// Beside libfaketime: timers of more than five seconds follow the server's clock when it jumps. The clock itself is libfaketime's, so jobs in worker threads have it too.
const R=Date, st=globalThis.setTimeout, ct=globalThis.clearTimeout; const long=new WeakMap();
globalThis.setTimeout=function(fn,ms,...a){ if(!(ms>5000)) return st(fn,ms,...a); const due=R.now()+ms; const h=st(()=>{},2147483000); const t=setInterval(()=>{ if(R.now()>=due){ clearInterval(t); ct(h); fn(...a); } },200); t.unref(); long.set(h,t); return h; };
globalThis.clearTimeout=function(h){ if(h&&typeof h==='object'&&long.has(h)){ clearInterval(long.get(h)); } return ct(h); };
