// paid.mjs fill <file> : a company of 0.3.0 gets bills, payments, matches, a write-off, a deposit, a payment reversed and one in euros. paid.mjs check <file> : the same amounts after the update, and work that goes on from them. Worked out by hand.
import fs from 'node:fs'; import * as k from '../m/kit.mjs'; const {U,D,s,must}=k; const [,,mode,file]=process.argv, F='tmp/'+file+'.json';
if(mode==='fill'){ const O={}; await k.fx('EUR',.9,D(-100)); await k.fx('EUR',.8,D(-20));
 const n=O.n=await k.cust('NORTH'); O.b1=await k.posted(n,[1000],{on:-60}); O.b2=await k.posted(n,[500],{on:-50}); O.b3=await k.posted(n,[300],{on:-40});
 O.p1=await k.pay(n,600,[[O.b1,600]],{on:-45}); O.p2=await k.pay(n,490,[[O.b2,490,{off:10}]],{on:-44}); O.p3=await k.pay(n,200,[],{on:-43}); O.p4=await k.pay(n,300,[[O.b3,300]],{on:-30}); must(await k.revPay(n,O.p4,-20),'reverse a payment');
 const r=await k.rate(20),i=await k.item('DESK'); O.o=await k.so(n,[[i,10,180,{tax_rate:r}]],{deposit_percent:30}); O.dep=await k.pay(n,648,[{order:O.o,amount:648}],{on:-35}); await k.deliver(O.o,[[0,4]],-34); O.b4=await k.billed(O.o,{bill_date:D(-33)});
 const e=O.e=await k.cust('SOUTH',{currency:'EUR'}); O.eb=await k.posted(e,[500],{on:-30}); O.ep=await k.pay(e,500,[[O.eb,500]],{on:-10,cur:'EUR'});
 const m=O.m=await k.supp('MILL'); O.mb=await k.posted(m,[1000],{on:-30}); O.mp=await k.pay(m,700,[[O.mb,700]],{on:-15}); O.mq=await k.pay(m,50,[],{on:-14});
 fs.writeFileSync(F,JSON.stringify(O)); }
const O=JSON.parse(fs.readFileSync(F)),t=k.mk(mode==='fill'?'0.3.0  ':'UPDATED');
const base=async()=>{ t.eq('open: bills of NORTH 1,000 500 300 864, a payment not matched, one reversed, the deposit',(await k.opens(O.b1,O.b2,O.b3,O.b4,O.p3,O.p4,O.dep)),[400,0,300,216,-200,0,0]); t.eq('NORTH owes',await k.owes(O.n),716); t.eq('SOUTH: bill and payment in euros',await k.opens(O.eb,O.ep),[0,0]); t.eq('MILL: bill, a payment not matched',await k.opens(O.mb,O.mq),[300,-50]); t.eq('MILL is owed',await k.owes(O.m),250);
 const c=await s.sql("select (select count(*) from erp_customer_payment where status<>'draft')::int c,(select count(*) from erp_supplier_payment where status<>'draft')::int s,(select count(*) from erp_receivable_entry)::int e,(select count(*) from erp_payable_entry)::int f"); t.say('payments of customers, of suppliers, entries on both sides',c[0]); };
k.useMain((await s.sql('select warehouse w from erp_sales_order where id=$1',[O.o.id]))[0].w); await base();
if(mode==='check'){ const st=await k.statement(O.n,-90,0); t.eq('the statement of NORTH ends with',st.after,716); const a=await k.ageing(O.n); t.say('ageing',a.rows);
 t.yes('the payment of 200 is matched with the first bill',await k.match(O.n,[await k.itemOf(O.b1),await k.itemOf(O.p3)])); t.eq('open',await k.opens(O.b1,O.p3),[200,0]);
 t.yes('the payment of 600 from before is reversed',await k.revPay(O.n,O.p1,0)); t.eq('open',await k.opens(O.b1,O.p1),[800,0]); const w=(await k.entries(O.b2,'written_off'))[0]; t.yes('the write-off from before is undone',await k.undo(w.id)); t.eq('open',await k.opens(O.b2),[10]);
 await k.deliver(O.o,[[0,6]],0); const b=await k.billed(O.o); t.eq('the rest of the order, 1,296.00, the deposit is used up',await k.opens(b),[1296]); t.eq('NORTH owes',await k.owes(O.n),2622);
 t.yes('MILL is paid the rest',await k.tryPay(O.m,300,[[O.mb,300]])); t.eq('MILL is owed',await k.owes(O.m),-50);
 const h=await U.mark.patch('erp_supplier',O.m.id,{payments_on_hold:true,payments_held_because:'Two desks were broken'}); t.yes('payments to MILL are put on hold',h); t.no('a payment to MILL',await k.tryPay(O.m,5,[]),'Two desks were broken');
 for(const [n,v] of Object.entries(await k.whole())) t.eq('rows that do not agree, '+n,v.length,0); }
console.log(k.score()); process.exit(0);
