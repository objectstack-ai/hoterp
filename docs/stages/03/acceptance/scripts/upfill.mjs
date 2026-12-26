// Fills an installation of the older version. STOCK=1: only stock exists there (0.2.0)
import fs from 'node:fs'; import * as k from './kit.mjs'; const {U,D}=k; const O={};
const it=O.desk=await k.item('DESK'), it2=O.lamp=await k.item('LAMP',{decimals:2}); const c=O.north=await k.cust('NORTH'), v=O.mill=await k.supp('MILL'); O.south=await k.cust('SOUTH');
O.sale=await k.sold(c,[[it,6],[it2,2.5]],-20); O.buy=await k.bought(v,[[it,30]],-25); await k.sold(null,[[it,1]],-10); await k.revM(await k.sold(c,[[it,3]],-9)); k.must(await k.move({movement_type:'transfer',from_warehouse:(await k.main()).id,to_warehouse:(await k.wh('SPARE')).id},[[it,20]]),'transfer');
if(!process.env.STOCK){ const s=(q,price,h,go)=>k.so(h?.c??c,[[it,q,price]],(({c,...x})=>x)(h??{}),go);
 O.a=await s(10,180); await k.deliver(O.a,[[0,4]],-5); O.b=await s(10,180); await k.deliver(O.b,[[0,4]],-5); for(const i of [1,2,3]) O['d'+i]=await s(10,100,{c:await k.cust('NORTH')},false); const w=O.west=await k.cust('WEST');
 O.closed=await s(8,50,{c:w}); await k.deliver(O.closed,[[0,5]],-4); k.must(await k.S('close',O.closed),'close');
 O.ret=await s(9,20,{c:w}); const d=await k.deliver(O.ret,[[0,9]],-8); await k.comeBack(d,[[0,2]],-6);
 O.p=await k.po(v,[[it,12,70],[it2,3.25,19.99]]); await k.receive(O.p,[[0,12],[1,3.25]],-7); O.q=await k.po(v,[[it,5,71]]); await k.receive(O.q,[[0,2]],-6); }
fs.writeFileSync(`tmp/${k.DB}.json`,JSON.stringify(O)); console.log('filled',Object.keys(O).join(' ')); process.exit(0);
