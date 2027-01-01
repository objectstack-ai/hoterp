// The new examples NEW-J to NEW-N (one company) of acceptance/costs/new-examples.md. A database of its own.
import {s,U,D,N,mk,must,item,supp,cust,so,po,deliver,receive,comeBack,move,main,rate,cat,fx,bill,billed,B,BL,post,edit,dline,dropLine,addLine,hand,paper,posted,accept,credit,creditBill,payment,postPay,pay,itemOf,owes,open,bought,answer,uq,lines,whole,score} from './kit.mjs'; import * as c from './ck.mjs'; import fs from 'node:fs';
const J=mk('NEW-J'),K=mk('NEW-K'),L=mk('NEW-L'),M=mk('NEW-M'),X=mk('NEW-N');
await main(); await c.settings(c.ACCOUNTS); await fx('EUR',0.9,D(-60)); await fx('EUR',0.92,D(-6));
const freight=await U.mark.create('erp_bill_category',{name:'Freight',active:true,account:'FREIGHT'});
const none={stock:0}, wh=(await main()).id;
const inn=(it,q,cost,day,reason='opening_stock',o={})=>move({movement_type:'receipt',reason,to_warehouse:wh,movement_date:D(day),...o},[[it,q,cost===undefined?{}:{unit_cost:cost}]]).then(r=>must(r,'in'));
const out=(it,q,day,reason,o={})=>move({movement_type:'issue',reason,from_warehouse:wh,movement_date:D(day),...o},[[it,q]]).then(r=>must(r,'out'));
// J, first part
const bolt=await item('BOLT',none), mill=await supp('MILL'); const j1=await inn(bolt,7,1.37,-40), j2=await inn(bolt,5,1.9,-30,'purchase'), j3=await out(bolt,4,-30,'own_use'), j4=await out(bolt,3,-30,'sale'), j5=await out(bolt,5,-20,'scrap');
// K
const knob=await item('KNOB',none), eu=await supp('KNOPF',{currency:'EUR'}), cc=await rate(4,{counts_as_cost:true}); const ko=await po(eu,[[knob,30,2.3,{tax_rate:cc}]],{on:D(-14)}); const kr=await receive(ko,[[0,20]],-12); const ks=await out(knob,8,-11,'sale');
// L
const lamp=await item('LAMP',none), north=await cust('NORTH'), t7=await rate(7.25); await inn(lamp,10,4,-25); await inn(lamp,10,5,-20,'purchase'); const lo=await so(north,[[lamp,12,9.99,{discount:5,tax_rate:t7}]],{on:D(-30)}); const d1=await deliver(lo,[[0,4]],-22), d2=await deliver(lo,[[0,8]],-18);
// M
const glue=await item('GLUE',none); const m1=await inn(glue,3,undefined,-14,'found'), m2=await out(glue,2,-13,'sample');
await c.job();
J.eq('opening, bought, own use, sold, scrapped',await Promise.all([j1,j2,j3,j4,j5].map(x=>c.lineWorth(x.l[0]))),[9.59,9.5,-6.36,-4.77,-7.96]); J.eq('stock',await c.worth(bolt),[0,0]);
K.eq('the receipt, expected and final; sold; left',[await c.lineWorth(kr.l[0],0,'split'),await c.lineWorth(ks.l[0]),await c.worth(knob)],[[52,0],-20.8,[12,31.2]]);
M.eq('found and samples, and listed',[await c.lineWorth(m1.l[0]),await c.lineWorth(m2.l[0]),(await c.cost(glue))[2],await c.missing(glue)],[0,0,true,1]);
// J, the late receipt
const j6=await inn(bolt,2,3.005,-35,'purchase',{supplier:mill.id});
// K, the bill, credit and freight
const kb=must(await bill(ko),'Bill').made[0]; await edit(kb,{bill_date:D(-8)}); const [kl]=await BL(kb); must(await dline(kb,kl.id,{price:2.36}),'price'); await paper(kb); K.no('a dearer bill',await post(kb),'Purchasing'); must(await accept(kb),'accept'); K.yes('the bill',await post(kb)); K.eq('net, tax, total, company amount',Object.values(await B(kb)).slice(3,7),[47.2,1.89,49.09,54.54]);
const kc=must(await creditBill(eu,kb,true),'credit').made[0]; await edit(kc,{bill_date:D(-5)}); const [kcl]=await BL(kc); must(await dline(kc,kcl.id,{amount:5}),'amount'); await paper(kc); K.yes('the credit',await post(kc)); K.eq('credit: net, tax, company',(({net,tax,company})=>[net,tax,company])(await B(kc)),[5,.2,5.65]);
await c.settings({approve_payments_above:40,approve_bills_above:7});
const carrier=await supp('CARRIER'); const fb=await hand(carrier,[{category:freight.id,quantity:1,price:7.77}],{on:-3}); await paper(fb); const [fl]=await BL(fb);
X.no('the carrier\'s bill by Accounts, not approved',await post(fb),'7.00'); X.no('Accounts approves',await U.anna.act('erp_purchase_bill','erp_approve_purchase_bill',fb)); X.yes('the accounts manager approves',await U.mark.act('erp_purchase_bill','erp_approve_purchase_bill',fb)); X.yes('then Accounts posts it',await post(fb));
K.no('Accounts posts an added cost of 5.00 for a line of 7.77',await c.tryEntry('added_cost',-3,[kr.l[0]],{spread:'by_value',purchase_bill_line:fl.id,amount:5},U.anna)); const ke=K.yes('Accounts posts the added cost',await c.tryEntry('added_cost',-3,[kr.l[0]],{spread:'by_value',purchase_bill_line:fl.id},U.anna)); K.eq('its share',await c.shares(ke),[7.77]);
// L, bills
const b1=must(await bill(lo),'Bill').made[0]; const [l1]=await BL(b1); await dline(b1,l1.id,{quantity:5}); await edit(b1,{bill_date:D(-17)}); must(await post(b1)); const b2=must(await bill(lo),'Bill').made[0]; await edit(b2,{bill_date:D(-17)}); must(await post(b2));
L.eq('bill of 5, bill of 7: net, tax',[b1,b2].length&&(await Promise.all([b1,b2].map(async x=>{const b=await B(x);return [b.net,b.tax]}))),[[47.45,3.44],[66.43,4.82]]);
await c.job(); L.eq('margins of the two bills, before anything comes back',await c.margins(b1,b2),[[47.45,22.08,25.37],[66.43,30.92,35.51]]);
const back=await comeBack(d2,[[0,3]],-15); const lc=must(await credit(lo),'Credit').made[0]; await edit(lc,{bill_date:D(-12)}); must(await post(lc)); const lp=must(await creditBill(north,b1,true),'price only').made[0]; await edit(lp,{bill_date:D(-12)}); const [pl]=await BL(lp); must(await dline(lp,pl.id,{price:2.5})); must(await post(lp));
L.eq('credit of 3 and of 2.50: net, tax',await Promise.all([lc,lp].map(async x=>{const b=await B(x);return [b.net,b.tax]})),[[28.47,2.07],[2.5,.18]]);
// M, set cost
M.no('Accounts enters a set cost',await U.anna.add('erp_cost_entry',{kind:'set_cost',entry_date:D(-9)})); M.yes('the stock manager sets the cost',await c.tryEntry('set_cost',-9,[[m1.l[0],{unit_cost:2.225}]],{},U.martin));
await c.job();
J.eq('own use, sold, scrapped after the late receipt',await Promise.all([j6,j3,j4,j5].map(x=>c.lineWorth(x.l[0]))),[6.01,-7.17,-5.38,-8.96]); J.eq('stock',await c.worth(bolt),[2,3.59]); J.eq('stock on D-35, D-30',[await c.worth(bolt,-35),await c.worth(bolt,-30)],[[9,15.6],[7,12.55]]);
K.eq('stock on D-12, -11, -8, -5, -3',await Promise.all([-12,-11,-8,-5,-3].map(d=>c.worth(knob,d).then(x=>x[1]))),[52,31.2,32.72,29.26,33.92]); K.eq('sold on these days',await Promise.all([-11,-8,-5,-3].map(d=>c.lineWorth(ks.l[0],d))),[-20.8,-21.82,-19.5,-22.61]); K.eq('the receipt, expected and final, D-8 and today',[await c.lineWorth(kr.l[0],-8,'split'),await c.lineWorth(kr.l[0],0,'split')],[[0,54.54],[0,56.53]]);
L.eq('margins',await c.margins(b1,b2,lc,lp),[[47.45,21.73,25.72],[66.43,30.43,36],[-28.47,-13.04,-15.43],[-2.5,0,-2.5]]); L.eq('stock',await c.worth(lamp),[11,50.88]);
M.eq('found, samples, left; on D-10; listed',[await c.lineWorth(m1.l[0]),await c.lineWorth(m2.l[0]),await c.worth(glue),await c.worth(glue,-10),(await c.cost(glue))[2]],[6.68,-4.45,[1,2.23],[1,0],false]);
// N, payments
const pn=await payment(north,88,[{bill:b2,amount:40.71},{bill:b1,amount:47.29,off:.92}],{on:-2}); X.yes('Accounts posts what the customer paid',await postPay(north,pn.id)); X.eq('open on the two bills',await owes(north),0);
const pe=await payment(eu,43.89,[{bill:kb,amount:43.89}],{on:-2,cur:'EUR',acc:'USD',account_amount:47.71}); X.no('43.89 EUR to the supplier',await postPay(eu,pe.id),'40.00'); X.yes('approved',await U.mark.act('erp_supplier_payment','erp_approve_supplier_payment',pe.id)); X.yes('posted by Accounts',await postPay(eu,pe.id)); X.eq('owed in EUR',await owes(eu),0);
// N, the closings
X.no('accounts through D-16 before stock',await c.close(-16)); must(await c.closeStock(-1)); X.no('Accounts closes',await c.close(-16,U.anna)); X.no('the stock manager closes accounts',await c.close(-16,U.martin)); X.no('through today',await c.close(0));

const flat=(f)=>({stock:[f.stock.start,f.stock.end],changes:f.stock.changes,rnb:f.received_not_billed,bnh:f.billed_not_here,dnb:[f.delivered_not_billed.at_cost,f.delivered_not_billed.at_price],billed:[f.customers.billed,f.suppliers.billed],tax:[f.customers,f.suppliers].map(x=>x.taxes.map(y=>y.amount)),owed:[f.customers,f.suppliers].map(x=>Object.fromEntries(x.open.map(y=>[y.currency,y.owed]))),money:f.money.map(m=>[m.currency,m.received,m.paid]),off:f.customers.written_off});
const sortJ=(j)=>j.map(x=>x.join(' ')).sort(); const Z={rnb:'6.01',bnh:'0.00',dnb:['0.00','0.00'],money:[],off:[]};
const months={[-16]:{stock:['0.00','40.59'],changes:{bought:'65.51',sold:'-58.38',own_use:'-7.17',scrap:'-8.96',opening_stock:'49.59'},...Z,billed:['113.88','0.00'],tax:[['8.26'],[]],owed:[{USD:'122.14'},{}]},
 [-4]:{stock:['40.59','85.96'],changes:{bought:'48.76',sold:'-5.62',samples:'-4.45',counts:'6.68'},...Z,billed:['-30.97','47.01'],tax:[['-2.25'],['1.88']],owed:[{USD:'88.92'},{EUR:'43.89'}]},
 [-1]:{stock:['85.96','90.62'],changes:{sold:'-3.11',added_cost:'7.77'},...Z,billed:['0.00','7.77'],tax:[[],[]],owed:[{USD:'0.00'},{EUR:'0.00',USD:'7.77'}],money:[['USD','88.00','47.71']],off:[{currency:'USD',early_payment_discount:'0.92'}]}};
const srt=(o)=>JSON.parse(JSON.stringify(o),(k,v)=>v&&typeof v==='object'&&!Array.isArray(v)?Object.fromEntries(Object.entries(v).sort()):v);
for(const d of [-16,-4,-1]){ X.yes('accounts through D'+d,await c.tryClose(d)); const got=flat((await c.month(d)).figures),w=srt(months[d]),g=srt(got); for(const k of Object.keys(w)) X.eq(`through D${d}, ${k}`,g[k],w[k]); }
const count=async(e)=>{const o=[]; for(const n of ['sales_bills','purchase_bills','customer_payments','supplier_payments']) o.push((await c.sheet(e,n)).length); const m=await c.sheet(e,'matches'); return [...o,m.filter(x=>x.kind==='match').length,m.filter(x=>x.kind==='write_off').length];};
const e1=await c.exported(-4),a=D(-16),b=D(-4),z=D(-1);
X.eq('export through D-4: bills to customers with credits, of suppliers, payments, matches, write-offs',await count(e1),[4,2,0,0,3,0]);
X.eq('its journals',sortJ(await c.journal(e1)),sortJ([[a,'stock','STOCK',40.59],[a,'own_use','OWN',7.17],[a,'scrap','SCRAP',8.96],[a,'opening_stock','OPENING',-49.59],[a,'received_not_billed','RNB',-6.01],[a,'cost_of_goods','COGS',-1.12],[b,'stock','STOCK',45.37],[b,'samples','SAMPLES',4.45],[b,'count_differences','COUNTS',-6.68],[b,'exchange_rates',null,.13],[b,'cost_of_goods','COGS',-43.27]]));
const e2=await c.exported(-1); X.eq('export through D-1',await count(e2),[0,1,1,1,3,1]); X.eq('its journal',sortJ(await c.journal(e2)),sortJ([[z,'stock','STOCK',4.66],[z,'added_cost','FREIGHT',-7.77],[z,'cost_of_goods','COGS',3.11]]));
// the paper of MILL
const r=must(await U.anna.act('erp_stock_movement','erp_bill_bought_goods',null,{_selectedIds:[j6.id]}),'Bill'); const [mb]=(await s.sql(`select id from erp_purchase_bill where supplier=$1 and status='draft'`,[mill.id])); await edit(mb.id,{bill_date:D(-4)}); const [ml]=await BL(mb.id); await dline(mb.id,ml.id,{price:3.1}); await paper(mb.id); must(await accept(mb.id),'accept');
X.no('the paper of MILL, while D-4 is closed',await post(mb.id)); X.no('Accounts opens again',await c.close(-10,U.anna)); X.yes('opened again through D-10',await c.close(-10)); X.yes('the paper is posted',await post(mb.id)); await c.job();
J.eq('own use, sold, scrapped, left',[...await Promise.all([j3,j4,j5].map(x=>c.lineWorth(x.l[0]))),(await c.worth(bolt))[1]],[-7.23,-5.42,-9.03,3.61]);
X.no('closed through D-1',await c.tryClose(-1),D(-4)); X.yes('closed through D-4',await c.tryClose(-4)); { const f=flat((await c.month(-4)).figures); X.eq('from D-15 through D-4',srt([f.stock,f.changes,f.rnb]),srt([['40.59','85.98'],{bought:'48.95',own_use:'-0.06',sold:'-5.66',samples:'-4.45',scrap:'-0.07',counts:'6.68'},'0.00'])); }
X.yes('closed through D-1',await c.tryClose(-1)); X.eq('start and end',flat((await c.month(-1)).figures).stock,['85.98','90.64']); const e3=await c.exported(-1); X.eq('the next export',await count(e3),[0,1,0,0,0,0]);
X.eq('its journal',sortJ(await c.journal(e3)),sortJ([[b,'stock','STOCK',.02],[b,'own_use','OWN',.06],[b,'scrap','SCRAP',.07],[b,'received_not_billed','RNB',6.01],[b,'cost_of_goods','COGS',-6.16]]));
const w=await whole(); for(const [k,v] of Object.entries(w)) X.eq('rows that do not agree, '+k,v.length,0);
fs.writeFileSync('/home/claude/acc/out/own-c.txt',lines.join('\n')+'\n'+score()+'\n'); console.log(score()); process.exit(0);
