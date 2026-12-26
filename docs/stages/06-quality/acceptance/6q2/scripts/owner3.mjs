// The owner deletes an open inspection of pieces, a started one, and an open hold
import {U,s,one,wh,plan,item,put,order,report,insp,finish,start,holdOf,op,st,whole,holdGoods,finishOrder,mk} from './kit.mjs'; const t=mk('OWNER'); const L=await plan(),w=await wh();
const mkp=async()=>{const x=await item('DESK'),o=await order(x,5,w,{},[[10,'Assemble',{plan:L}],[20,'Pack']]); const r=await report(o.ops[10],5); return {o,a:o.ops[10],i:(await insp(r.id))[0]};};
let d=await mkp(); let r=await U.olive.del('erp_inspection',d.i.id); t.say('deletes an open inspection of 5 pieces:',r.status,r.message??'done'); t.say('good, scrapped, to inspect, held, ready, left; still there',await op(d.a),(await s.sql('select id from erp_inspection where id=$1',[d.i.id])).length); const f=await finishOrder(d.o); t.say('Finish of the order:',f.status,f.message??'done');
d=await mkp(); await start(d.i.id); r=await U.olive.del('erp_inspection',d.i.id); t.say('a started one:',r.status,r.message??'done');
d=await mkp(); await finish(d.i.id,2); const h=await holdOf(d.i.id); r=await U.olive.del('erp_hold',h.id); t.say('an open hold of 2 pieces:',r.status,r.message??'done');
r=await U.olive.del('erp_inspection',d.i.id); t.say('a done inspection:',r.status,r.message??'done');
const x=await item('PANEL'); await put(w,x,10); const g=await holdGoods(w,x,3); r=await U.olive.del('erp_hold',g.id); t.say('an open hold of 3 goods:',r.status,r.message??'done',await st(w,x));
t.say('rows that do not agree:',Object.fromEntries(Object.entries(await whole()).map(([k,v])=>[k,v.length])));
