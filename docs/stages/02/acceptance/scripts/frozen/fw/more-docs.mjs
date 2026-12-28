// a draft delivery for the picking slip, and an issue of 30 bolts that is to be reversed
import {site} from '../s2/lib.mjs'; const s=site(process.env.O,process.env.DB), u=await s.as('cody.marsh'); const one=async q=>(await s.sql(q))[0];
const o=await one("select id from erp_sales_order where order_number='SO-000003'"); console.log(JSON.stringify(await u.act('erp_sales_order',process.env.DEL,o.id)).slice(0,300));
const k=await one("select w.id w,i.id i from erp_warehouse w,erp_item i where w.code='YARD' and i.code='BOLT-8'"), [m]=await s.sql("select id from erp_stock_movement where status='draft'"); console.log(JSON.stringify(await u.act('erp_stock_movement',process.env.POST,m.id)).slice(0,300)); process.exit(0);
