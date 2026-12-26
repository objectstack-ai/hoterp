// A second calculation of the plan, written for this acceptance from rules 254 to 261 of docs/stages/05/design.md alone, without the app's code and without test/oracle/.
// Left out: rework (a material that is the product itself), places other than the main one, items that cannot be planned. Numbers are whole hundred-thousandths, days whole days after T.
const W=(x)=>Math.round(Number(x)*1e5), N=(w)=>w/1e5; const up=(a,b)=>Number((BigInt(a)+BigInt(b)-1n)/BigInt(b));
export const planOf=({today,items,needs,supplies,stock,minimum,bills,early=7,less=5})=>{ // items: code -> {make,days,small,mult,together,dec}; needs/supplies with own days
 const code=Object.keys(items); const lv={}; const parents=(c)=>code.filter(p=>items[p].make&&bills[p].lines.some(l=>l.item===c)); const depth=(c)=>lv[c]??=Math.max(-1,...parents(c).map(depth))+1;
 const through=(c)=>items[c].days+(items[c].make?Math.max(0,...bills[c].lines.filter(l=>items[l.item]).map(l=>through(l.item))):0);
 const raise=(c,w)=>{const i=items[c]; w=Math.max(w,W(i.small||0)); if(i.mult) w=up(w,W(i.mult))*W(i.mult); const s=10**(5-i.dec); return up(w,s)*s;};
 const S=[], rows=[], cover={}, order=code.slice().sort((a,b)=>depth(a)-depth(b)||(a<b?-1:1)), fromAbove=[]; const work={};
 for(const n of needs) if(n.wo) (work[n.wo]??=[]).push(n);
 const all=[...supplies.map(s=>({...s,q:W(s.q),left:W(s.q),d:Math.max(today,s.own),covers:[]}))];
 for(const c of order){ const i=items[c]; const sup=all.filter(s=>s.item===c);
  const mine=needs.filter(n=>n.item===c).map(n=>Object.assign(n,{q:W(n.q),res:Math.min(W(n.res||0),W(n.q)),d:Math.max(today,n.own),by:[],minimum:n.wo?!!all.find(s=>s.wo===n.wo)?.minOnly:false}));
  for(const g of rows.filter(r=>r.kind==='make')) for(const l of bills[g.item].lines) if(l.item===c){ const q=(()=>{const a=BigInt(W(l.q))*BigInt(W(g.q))*BigInt(W(100+l.waste)),b=BigInt(W(bills[g.item].makes))*BigInt(W(100)); const s=BigInt(10**(5-i.dec)); return Number((a+b*s-1n)/(b*s)*s);})(); const n={item:c,q,res:0,own:g.start,d:Math.max(today,g.start),rank:2,no:g.item,line:l.line,by:[],minimum:g.minOnly,sug:g}; (g.mats??=[]).push(n); mine.push(n); }
  if(minimum[c]){ const d=today+through(c); mine.push({item:c,q:W(minimum[c]),res:0,own:d,d,rank:3,no:'',line:0,by:[],minimum:true}); }
  mine.sort((a,b)=>a.d-b.d||a.rank-b.rank||(a.no<b.no?-1:a.no>b.no?1:0)||a.line-b.line);
  // what is reserved is covered from the stock; if more is reserved than is there, the latest needs lose theirs
  let have=W(stock[c]||0), reserved=mine.reduce((s,n)=>s+n.res,0); for(const n of mine.slice().reverse()){ if(reserved<=have) break; const x=Math.min(n.res,reserved-have); n.res-=x; reserved-=x; } let free=have-reserved;
  for(const n of mine){ n.left=n.q-n.res; if(n.res) n.by.push({r:today,q:n.res}); }
  const give=(s,n)=>{const x=Math.min(s.left,n.left); if(x>0){ s.left-=x; n.left-=x; n.by.push({s,q:x}); s.covers.push({n,q:x}); }};
  for(const s of sup) if(s.forLine) for(const n of mine) if(n.id===s.forLine) give(s,n);
  sup.sort((a,b)=>a.d-b.d||(a.draft?1:0)-(b.draft?1:0)||a.rank-b.rank||(a.no<b.no?-1:a.no>b.no?1:0)||a.line-b.line);
  for(const n of mine){ const x=Math.min(free,n.left); if(x>0){ free-=x; n.left-=x; n.by.push({r:today,q:x}); } for(const s of sup) if(n.left) give(s,n); }
  const mk=[]; for(let k=0;k<mine.length;k++){ const n=mine[k]; for(const g of mk) if(n.left) give(g,n); if(!n.left) continue; const base=Math.max(n.d,today+i.days); let sum=0; for(const m of mine.slice(k)) if(m.d<=base+i.together) sum+=m.left; const q=raise(c,sum); const g={item:c,kind:i.make?'make':'order',q:N(q),left:q,need:n.d,start:Math.max(today,n.d-i.days),covers:[]}; mk.push(g); for(const m of mine.slice(k)) if(m.d<=base+i.together) give(g,m); }
  for(const g of [...mk,...sup]) g.minOnly=g.covers.length>0&&g.covers.every(x=>x.n.minimum); rows.push(...mk);
  cover[c]=N(have+sup.reduce((s,x)=>s+x.q,0)+mk.reduce((s,g)=>s+W(g.q),0)-mine.reduce((s,n)=>s+n.q,0)); }
 // days from the bottom up
 const ready=(s)=>s.ready??=(()=>{ if(s.kind){ const d=s.start+items[s.item].days; return d+Math.max(0,...(s.mats||[]).map(m=>served(m)-s.start)); } if(s.wo) return s.d+Math.max(0,...(work[s.wo]||[]).filter(n=>n.q>0).map(n=>served(n)-n.d)); return s.d; })(); const served=(n)=>Math.max(today,...n.by.map(b=>b.s?ready(b.s):b.r));
 const sug=rows.map(g=>{const r=ready(g); return {kind:g.kind,item:g.item,q:g.q,need:g.need,start:g.start,ready:r,late:g.minOnly?0:Math.max(0,r-g.need),min:g.minOnly};});
 const messages=[]; for(const s of all) if(s.q>0||s.zero){ const real=s.covers.filter(x=>!x.n.minimum).map(x=>x.n).sort((a,b)=>a.d-b.d), f=real[0]; const put=(kind,v)=>messages.push(`${s.item} ${s.no}/${s.line} ${kind} ${v??''}`.trim());
  if(s.q>0){ if(f&&f.d<s.d) put('needed_earlier',f.own); if(f&&f.d>s.d+early&&!s.covers.some(x=>x.n.minimum)) put('too_early',f.own); const used=s.covers.reduce((a,x)=>a+x.q,0); if(!used) put('not_needed'); else { const r=raise(s.item,used); if((s.q-r)*100>less*s.q) put('less_needed',N(r)); } }
  if(s.draft||s.asked){ const d=Math.max(s.own,f?f.own:-1e9)-items[s.item].days; if(d<today) put('still_a_draft',d); } }
 const late=needs.filter(n=>n.so&&n.q>0).map(n=>({n,p:served(n)})).filter(({n,p})=>p>n.own).map(({n,p})=>`${n.item} ${n.no}/${n.line} ${n.own} ${p}`);
 return {sug,messages:messages.sort(),late:late.sort(),cover}; };
