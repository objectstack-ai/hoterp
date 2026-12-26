// again-after-error.mjs : on volume B, Order on four suggestions, one of each bought item; where it answers an error (objectstack#45453), what the same press finds then
import * as k from './kit.mjs'; import fs from 'node:fs'; const {U,q,ticked}=k; const out=[]; const say=(...a)=>{const x=a.join(' '); console.log(x); out.push(x);};
const state=async(ids)=>JSON.stringify((await q(`select count(*) filter (where status='accepted')::int accepted,count(*) filter (where status='open')::int open,(select count(*)::int from erp_purchase_order) orders,(select count(*)::int from erp_purchase_order_line) lines from erp_suggestion where id=any($1)`,[ids]))[0]);
const old=(await q(`select id from erp_suggestion where status='accepted' and purchase_order is not null`)).map(r=>r.id);
const press=async(what,ids)=>{ const a=Date.now(); const r=await ticked(U.greta,'erp_order_suggestions',ids); say(`${what}: ${((Date.now()-a)/1000).toFixed(2)} s, ${r.ok?'done '+k.msg(r):'refused '+r.status+' '+r.message.replaceAll('\n',' / ')}; now ${await state(ids)}`); };
if(old.length) await press('The four of the first try, pressed again',old);
const ids=(await q(`select distinct on (g.item) g.id from erp_suggestion g join erp_item i on i.id=g.item where g.status='open' and i.get_it_by='buying' and i.code like 'V%' order by g.item,g.needed_on`)).map(r=>r.id);
say('Four others before:',await state(ids)); await press('Order',ids); await press('Order again',ids);
const mk=(await q(`select g.id from erp_suggestion g join erp_item i on i.id=g.item where g.status='open' and i.get_it_by='making' and i.code like 'V%' and g.id in (select distinct on (item) id from erp_suggestion where status='open' order by item,needed_on) order by g.needed_on,i.code limit 100`)).map(r=>r.id);
const a=Date.now(); const m=await ticked(U.hanna,'erp_make_suggestions',mk); say(`${mk.length} suggestions to work orders: ${((Date.now()-a)/1000).toFixed(2)} s, ${m.ok?'done':'refused '+m.message}`);
fs.writeFileSync(k.A+'out/m/again-after-error.txt',out.join('\n')+'\n'); process.exit(0);
