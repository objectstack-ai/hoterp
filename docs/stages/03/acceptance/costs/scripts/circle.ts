// circle.ts, from manyorders.ts: PHASE=items the products too are in stock with a price; PHASE=orders the finished orders that make them from each other. Was: <orders> <products> <materials> [circle share %] : finished work orders spread over 290 days, never worked out, as after an update from 0.3.0; the rows of the product's own trial test/trials/costs/many-orders.test.ts. DB=… The last argument: -1 every material is another product, so that all of them go round in one circle; else that many of 100 orders take one of the products as their first material
import {site} from './../m/lib.mjs'; const s=(site as never as (p:string,d:string)=>{sql:(q:string)=>Promise<Record<string,string>[]>})('0',process.env.DB!), query=async<Row,>(x:string)=>s.sql(x) as never as Row[];
const [ORDERS,PRODUCTS,MATERIALS,SHARE]=process.argv.slice(2).map(Number), PER_ORDER=5;
(async()=>{ if(!(await query('select 1 from erp_warehouse limit 1')).length) await query(`insert into erp_warehouse (id,organization_id,created_by,updated_by,code,name,keeper,active) select 'w1',o.id,u.id,u.id,'MAIN','Main Warehouse',u.id,true from (select id from sys_organization limit 1) o,(select id from sys_user where email='olive.grant@example.com') u`); const [{organization,person}]=await query<{organization:string;person:string}>('select organization_id as organization, keeper as person from erp_warehouse limit 1');
    const stamp = `'${organization}', '${person}', '${person}'`;
    const by = 'id, organization_id, created_by, updated_by';
    const ledger = `insert into erp_stock_ledger (${by}, ledger_date, item, warehouse, quantity, unit, reason, source_object, source_record, source_line, source_line_number, source_document_number, posted_by, posted_at)`;
    const orders = `generate_series(1, ${ORDERS}) o, lateral (select 'p' || o % ${PRODUCTS} as product, current_date - 300 + o * 290 / ${ORDERS} as made) d, (select id as warehouse from erp_warehouse limit 1) w`;
    const material = SHARE === -1 ? `'p' || (o * 7 + n * 13) % ${PRODUCTS}` : `case when n = 1 and o % 100 < ${SHARE || 0} then 'p' || (o * 3 + 1) % ${PRODUCTS} else 'm' || (o * 7 + n) % ${MATERIALS} end`;
    const all=(`
      insert into erp_item (${by}, code, name, base_unit, decimals, batch_tracked, active)
        select kind || i, ${stamp}, upper(kind) || i, 'Item ' || kind || i, 'H87', 0, false, true from (values ('p', ${PRODUCTS}), ('m', ${MATERIALS})) kinds (kind, size), lateral generate_series(0, size - 1) i;
      ${ledger} select 'in-m' || i, ${stamp}, current_date - 400, 'm' || i, (select id from erp_warehouse limit 1), 100000, 'H87', 'purchase', 'erp_stock_movement', 'bought', 'in-m' || i, i + 1, 'BOUGHT', '${person}', now() - interval '400 days'
        from generate_series(0, ${MATERIALS} - 1) i;
      insert into erp_value_ledger (${by}, value_date, ledger_date, item, stock_ledger, quantity, unit, amount, kind, expected, source_object, source_record, source_line, source_line_number, source_document_number, posted_at)
        select 'v-' || id, organization_id, created_by, updated_by, ledger_date, ledger_date, item, id, quantity, unit, quantity * (1 + source_line_number % 9), 'price', false, source_object, source_record, source_line, source_line_number, source_document_number, posted_at
        from erp_stock_ledger where id like 'in-m%';
      ${ledger} select 'in-p' || i, ${stamp}, current_date - 400, 'p' || i, (select id from erp_warehouse limit 1), 1000, 'H87', 'purchase', 'erp_stock_movement', 'boughtp', 'in-p' || i, i + 1, 'BOUGHTP', '${person}', now() - interval '400 days'
        from generate_series(0, ${PRODUCTS} - 1) i;
      insert into erp_value_ledger (${by}, value_date, ledger_date, item, stock_ledger, quantity, unit, amount, kind, expected, source_object, source_record, source_line, source_line_number, source_document_number, posted_at)
        select 'v-' || id, organization_id, created_by, updated_by, ledger_date, ledger_date, item, id, quantity, unit, quantity * (1 + source_line_number % 9), 'price', false, source_object, source_record, source_line, source_line_number, source_document_number, posted_at
        from erp_stock_ledger where id like 'in-p%';
      insert into erp_stock_balance (${by}, item, item_code, warehouse, on_hand, waiting, held, unit, batch_key)
        select 'b-p' || i, ${stamp}, 'p' || i, 'P' || i, (select id from erp_warehouse limit 1), 1000, 0, 0, 'H87', '-' from generate_series(0, ${PRODUCTS} - 1) i;
      --SPLIT--
      insert into erp_work_center (${by}, code, name, hourly_rate, active) values ('wc', ${stamp}, 'WC', 'Bench', 36, true);
      insert into erp_work_order (${by}, order_number, revision, first_released_at, status, product, base_unit, bill_makes, quantity, to_make_quantity, made_quantity, open_quantity, may_exceed_percent, material_warehouse, product_warehouse, last_posted_on, finished_on, last_line_number)
        select 'wo' || o, ${stamp}, 'M' || lpad(o::text, 5, '0'), 1, made, 'finished', product, 'H87', 1, 10, 10, 10, 0, 0, warehouse, warehouse, made, made, ${PER_ORDER} from ${orders};
      insert into erp_work_order_operation (${by}, work_order, operation_number, name, work_center, reported, released, product, base_unit, minutes, good_quantity, scrapped_quantity, minutes_reported, ready_quantity, left_to_do_quantity)
        select 'op' || o, ${stamp}, 'wo' || o, 10, 'Make', 'wc', true, true, product, 'H87', 10, 10, 0, 100, 0, 0 from ${orders};
      insert into erp_work_order_material (${by}, work_order, line_number, item, base_quantity, base_unit, waste_percent, how_taken, warehouse, planned_quantity, required_quantity, issued_quantity, returned_quantity, taken_quantity, used_quantity, owed_quantity, still_needed_quantity, more_than_planned_quantity, released)
        select 'wm' || o || '-' || n, ${stamp}, 'wo' || o, n, ${material}, 1, 'H87', 0, 'when_reported', warehouse, 10, 10, 0, 0, 10, 10, 0, 0, 0, true from ${orders}, generate_series(1, ${PER_ORDER}) n;
      insert into erp_production_report (${by}, report_number, status, posted_at, work_order, operation, product, base_unit, report_date, good_quantity, scrapped_quantity, minutes, person)
        select 'r' || o, ${stamp}, 'R' || o, 'posted', made, 'wo' || o, 'op' || o, product, 'H87', made, 10, 0, 100, '${person}' from ${orders};
      insert into erp_production_report_cost (${by}, report, hourly_rate) select 'rc' || o, ${stamp}, 'r' || o, 36 from ${orders};
      ${ledger} select 'l' || o || '-' || n, ${stamp}, made, ${material}, warehouse, -10, 'H87', 'used_in_making', 'erp_production_report', 'r' || o, 'wm' || o || '-' || n, n, 'R' || o, '${person}', now() from ${orders}, generate_series(1, ${PER_ORDER}) n;
      ${ledger} select 'l' || o, ${stamp}, made, product, warehouse, 10, 'H87', 'made', 'erp_production_report', 'r' || o, 'r' || o, 0, 'R' || o, '${person}', now() from ${orders};
      analyze`); const [A,B]=all.split('--SPLIT--'); await query(process.env.PHASE==='items'?(process.env.BOUGHT==='0'?A.split(/;\n/).filter(x=>!/in-p/.test(x)).join(';\n'):A):B);
    process.exit(0); })();
