// Fills a company of 0.2.0, which has stock alone: what it is worth, sold, scrapped, counted, reversed, moved, in batches, and a draft that nobody has posted
import fs from 'node:fs'; import * as k from './kit.mjs'; import {inn,out,L,count} from './v0.mjs'; const {U,D,must}=k,O={};
const v=O.mill=await k.supp('MILL'),c=O.north=await k.cust('NORTH'),main=(await k.main()).id,spare=O.spare=await k.wh('SPARE');
const a=O.a=await k.item('CHAIR',{stock:0}); O.a1=await inn(a,10,4,-30,'opening_stock'); O.a2=await inn(a,20,5.5,-20,'purchase',{supplier:v.id}); O.a3=await k.sold(c,[[a,12]],-15); O.a4=await out(a,2,-10,'scrap'); O.a5=await inn(a,5,50,-8,'purchase',{supplier:v.id}); must(await k.revM(O.a5,-8),'reverse'); O.a6=must(await k.move({movement_type:'transfer',from_warehouse:main,to_warehouse:spare.id,movement_date:D(-6)},[[a,4]]),'transfer');
const b=O.b=await k.item('VARNISH',{base_unit:'LTR',decimals:3,batch_tracked:true,stock:0}); const lot=O.lot=(await U.keira.create('erp_batch',{item:b.id,batch_number:'L1',expires_on:D(200)})).id;
const mv=async(h,l,by=U.martin)=>{const m=await by.create('erp_stock_movement',h); await by.create('erp_stock_movement_line',{stock_movement:m.id,...l}); return m.id;};
const go=async(id,by=U.martin)=>must(await by.act('erp_stock_movement','erp_post_movement',id),'post');
await go(await mv({movement_type:'receipt',reason:'purchase',supplier:v.id,to_warehouse:main,movement_date:D(-25)},{item:b.id,batch:lot,quantity:7.5,unit_cost:2.2})); await go(await mv({movement_type:'issue',reason:'sale',customer:c.id,from_warehouse:main,movement_date:D(-12)},{item:b.id,batch:lot,quantity:2.125}));
const n=O.n=await k.item('HOOK',{stock:0}); O.n1=await inn(n,6,undefined,-18,'purchase',{supplier:v.id}); await k.sold(c,[[n,2]],-9);
const d=O.d=await k.item('TRAY',{stock:0}); await inn(d,9,1,-7); O.dc=await count(d,10); O.draft=await mv({movement_type:'issue',reason:'own_use',from_warehouse:main,movement_date:D(0)},{item:d.id,quantity:3},U.cody);
fs.writeFileSync('tmp/up20.json',JSON.stringify(O)); console.log('filled',Object.keys(O).length); process.exit(0);
