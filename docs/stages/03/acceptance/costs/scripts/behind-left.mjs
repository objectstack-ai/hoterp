// behind-left.mjs left 0 : what people read of an item that the runs leave out, as after two that ended at it; then 10 more come in. Only the part of its script that this acceptance names
import * as k from '../m/kit.mjs'; import * as c from '../m/ck.mjs'; import {it,inn,L} from '../m/v0.mjs'; const {s,U,D,must}=k; const [,,mode,n]=process.argv,N=Number(n);
const T=Date.now(),say=(...x)=>console.log(Math.round((Date.now()-T)/1000)+' s',...x.map(y=>typeof y==='string'?y:JSON.stringify(y)));
must(await c.settings(c.ACCOUNTS)); const i=await it(); const r=await inn(i,100,10,-20); await c.job();
const q=async(w,x,f)=>{const a=x.data?.records??x.data?.rows??x.data; say(w+':',x.ok?JSON.stringify(Array.isArray(a)?a.map(f):a).slice(0,500):'REFUSED '+x.message);};
const see=async w=>{say('== '+w); await q('Item Costs',await U.mark.call('POST','/data/erp_item_cost/query',{where:{item:i.id}}),x=>({quantity:x.quantity,value:x.value,average:x.average,cost_missing:x.cost_missing,valued_through:x.valued_through}));
 await q('Stock Value on a Day, today',await U.mark.call('POST','/analytics/dataset/query',{datasetName:'erp_value_ledger',selection:{dimensions:['item_code'],measures:['value'],runtimeFilter:{$and:[{item:i.id},{value_date:{$lte:D(0)}}]}}}),x=>x);
 say('the ledgers',(await s.sql('select sum(quantity)::float on_hand,count(*)::int as rows,(select count(distinct stock_ledger)::int from erp_value_ledger where item=$1) valued from erp_stock_ledger where item=$1',[i.id]))[0],'runs_ended',(await s.sql('select runs_ended from erp_item_cost where item=$1',[i.id]))[0]);
 say('runs over 3 s or failed',(await s.sql(`select status,round(duration_ms/1000.0,1)::float sec,left(error,110) e from sys_job_run where job_name='erp_work_out_costs' and (duration_ms>3000 or status='failed') order by started_at desc limit 4`)).map(x=>[x.status,x.sec,x.e]));};
await see('valued');
{await s.sql('update erp_item_cost set runs_ended=2 where item=$1',[i.id]); await inn(i,10,40,-3); await c.sleep(40000); await see('left out by the runs, and 10 more at 40.00 came in');}
const st=await c.closeStock(-1),x=await c.close(-1); say('Close Accounts:',x.ok,(x.message??'').slice(0,300)); process.exit(0);
