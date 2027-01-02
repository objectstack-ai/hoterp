// circle-see.mjs <product> : what people are shown for one product: before the orders that make the products from each other, or after them; SELL=1 sells and bills 4 of it first
import * as k from '../m/kit.mjs'; import * as c from '../m/ck.mjs'; const {s,U,D,must}=k; const i={id:process.argv[2],code:process.argv[2].toUpperCase()};
if(process.env.SELL){const p=await k.cust(),x=await k.so(p,[[i,4,50]],{on:D(-3)}); await k.deliver(x,[[0,4]],-2); const b=must(await k.bill(x),'Bill').made[0]; must(await k.edit(b,{bill_date:D(-2)})); must(await k.post(b),'bill'); console.log('4 sold at 50.00 and billed, dated two days ago'); await c.sleep(Number(process.env.MS??1000));}
const q=async(w,r,f)=>{const x=r.data?.records??r.data?.rows??r.data; console.log(w+':',r.ok?JSON.stringify(Array.isArray(x)?x.map(f):x).slice(0,600):'REFUSED '+r.message);};
await q('Item Costs',await U.mark.call('POST','/data/erp_item_cost/query',{where:{item:i.id}}),x=>({quantity:x.quantity,value:x.value,average:x.average,last_known:x.last_known,cost_missing:x.cost_missing,valued_through:x.valued_through,looked_at:x.looked_at}));
await q('Stock Value on a Day, today',await U.mark.call('POST','/analytics/dataset/query',{datasetName:'erp_value_ledger',selection:{dimensions:['item','item_code'],measures:['value'],runtimeFilter:{$and:[{item:i.id},{value_date:{$lte:D(0)}}]}}}),x=>x);
await q('margins',await U.mark.call('POST','/data/erp_sales_margin/query',{where:{item:i.id}}),x=>({amount:x.amount,cost:x.cost,margin:x.margin,cost_missing:x.cost_missing}));
await q('Costs missing',await U.mark.call('POST','/data/erp_goods_without_cost/query',{where:{item:i.id}}),x=>x.source_document_number);
console.log('rows of the stock ledger, and of them with a value:',JSON.stringify(await s.sql(`select count(distinct l.id)::int n, count(distinct v.stock_ledger)::int v from erp_stock_ledger l left join erp_value_ledger v on v.stock_ledger=l.id where l.item='${i.id}'`)));
process.exit(0);
