// Fills a company of 0.3.0 with what the new version has to value, and what the changed rules look at: EX-03-98 (twenty orders received, the bill to come), old sales and purchases, a delivery without a bill
import fs from 'node:fs'; import * as k from './kit.mjs'; const {U,D,must}=k; const O={};
const v=O.mill=await k.supp('MILL'),h=O.holz=await k.supp('HOLZ',{currency:'EUR'}),c=O.north=await k.cust('NORTH');
await k.fx('EUR',.9,D(-100)); await k.fx('EUR',.8,D(-20));
O.items=[]; O.orders=[]; await Promise.all(Array.from({length:20},async(_,n)=>{const i=await k.item('DESK',{stock:0}); const x=await k.po(v,[[i,10,100]],{on:D(-50)}); x.r=await k.receive(x,[[0,10]],-45); O.orders.push(x); O.items.push(i);}));
// EX-03-113, case 1: the order is confirmed on day -90 at 0.90, received on day -80
const e=O.euro=await k.item('BOOK',{stock:0}); O.eo=await k.po(h,[[e,50,80]],{on:D(-90)}); O.er=await k.receive(O.eo,[[0,50]],-80);
// 10 came at 100.00, 4 sold and billed, 4 delivered and not billed, 1 scrapped; 2 went back
const i=O.lamp=await k.item('LAMP',{stock:0}); O.po=await k.po(v,[[i,10,100]],{on:D(-60)}); const r=O.r=await k.receive(O.po,[[0,10]],-55); O.pb=await k.billed(O.po,{bill_date:D(-54)}); O.s1=await k.so(c,[[i,4,180]],{on:D(-53)}); O.d1=await k.deliver(O.s1,[[0,4]],-52); O.b1=await k.billed(O.s1,{bill_date:D(-51)}); O.s2=await k.so(c,[[i,3,180]],{on:D(-50)}); O.d2=await k.deliver(O.s2,[[0,3]],-49);
must(await k.move({movement_type:'issue',reason:'scrap',from_warehouse:(await k.main()).id,movement_date:D(-48)},[[i,1]]),'scrap'); O.main=(await k.main()).id;
// goods without an order: with a cost, without one
const j=O.shelf=await k.item('SHELF',{stock:0}); O.buy=await k.bought(v,[[j,10]],-40); await k.sold(c,[[j,4]],-39);
fs.writeFileSync(`tmp/${k.DB}.json`,JSON.stringify(O)); console.log('filled'); process.exit(0);
