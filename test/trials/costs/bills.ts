import type { RunningApp } from '../../kit/app';

/** Of the newest day's 500,000 / 10 lines, the bills of the first five hundred items: 500 bills of 5 lines that no margin was worked out for. */
export const NEW_LINES = 2_500;

/**
 * On top of `loadVolume`, what two hundred days of buying and selling leave behind: every goods issue is billed to one of 1,000 customers at 3 each, in 100,000 bills of 5 lines, and every receipt by one of
 * 200 suppliers at 2 each, in another 100,000. All that came in was received at 2, not billed, first, so there are 2,000,000 rows of value, and all of it is valued. Not billed are the 500 items `V00001` to
 * `V00500` of the last receipts. Every line has its margin but the newest `NEW_LINES`. Written past the app, like the volume.
 */
export const loadBills = async ({ database }: RunningApp) => {
  const stamp = 'organization_id, created_by, updated_by';
  // The parts of the id of a ledger row: `volume-l<item>-<warehouse>-<number of the row>`.
  const rows = `(select l.*, substr(split_part(id, '-', 2), 2)::int as i, split_part(id, '-', 3)::int as w, split_part(id, '-', 4)::int as n from erp_stock_ledger l where id like 'volume-l%') l`;
  const side = { sales: { party: 'customer', Party: 'erp_customer', from: 'quantity < 0', price: 3, many: 1_000 }, purchase: { party: 'supplier', Party: 'erp_supplier', from: 'quantity > 0 and not (n = 19 and i <= 500)', price: 2, many: 200 } };
  const parties = Object.values(side).map(({ party, Party, many }) => `
    insert into ${Party} (id, ${stamp}, code, name, currency)
      select 'volume-${party}' || p, ${stamp}, 'V' || p, 'Volume ${party} ' || p, 'USD' from generate_series(0, ${many - 1}) p, (select ${stamp} from erp_warehouse where id = 'volume-w1') s`);
  const bills = Object.entries(side).map(([kind, { party, from, price, many }]) => `
    insert into erp_${kind}_bill (id, ${stamp}, bill_number, status, kind, ${party}, bill_date, rate_date, due_date, currency, net, tax, total, company_amount, exchange_rate, last_line_number, posted_at)
      select 'volume-b' || n || '-' || w || '-' || i / 5, max(organization_id), max(created_by), max(updated_by), upper(left('${kind}', 1)) || 'B-V' || n || '-' || w || '-' || i / 5, 'posted', 'bill',
          'volume-${party}' || (i / 5 % ${many}), max(ledger_date), max(ledger_date), max(ledger_date) + 30, 'USD', sum(abs(quantity)) * ${price}, 0, sum(abs(quantity)) * ${price}, sum(abs(quantity)) * ${price}, 1, 5,
          max(posted_at) + (i / 5 * 5 + w) * interval '1 second'
        from ${rows} where ${from} group by n, w, i / 5;
    insert into erp_${kind}_bill_line (id, ${stamp}, ${kind}_bill, line_number, movement_line, item, quantity, unit, base_units_per_unit, base_quantity, base_unit, price, amount, rate_date, company_amount, exchange_rate)
      select 'volume-bl' || i || '-' || w || '-' || n, ${stamp}, 'volume-b' || n || '-' || w || '-' || i / 5, i % 5 + 1, source_line, item, abs(quantity), unit, 1, abs(quantity), unit, ${price}, abs(quantity) * ${price}, ledger_date,
          abs(quantity) * ${price}, 1 from ${rows} where ${from}`);
  await database.query(`
    ${parties.join(';')};
    insert into erp_stock_movement (id, ${stamp}, movement_number, movement_type, reason, status, movement_date, to_warehouse, from_warehouse, supplier, customer, posted_at)
      select distinct on (source_record) source_record, ${stamp}, source_document_number, case when quantity > 0 then 'receipt' else 'issue' end, reason, 'posted', ledger_date,
          case when quantity > 0 then warehouse end, case when quantity < 0 then warehouse end, case when quantity > 0 then 'volume-supplier0' end, case when quantity < 0 then 'volume-customer0' end, posted_at
        from ${rows} order by source_record;
    insert into erp_stock_movement_line (id, ${stamp}, stock_movement, line_number, item, unit, quantity, base_units_per_unit, base_quantity, unit_cost, billed_quantity)
      select source_line, ${stamp}, source_record, source_line_number, item, unit, abs(quantity), 1, abs(quantity), case when quantity > 0 then 2 end, case when n = 19 and i <= 500 then 0 else abs(quantity) end from ${rows};
    ${bills.join(';')};
    insert into erp_value_ledger (id, ${stamp}, value_date, ledger_date, item, stock_ledger, quantity, unit, amount, kind, expected, source_object, source_record, source_line, source_line_number, source_document_number, posted_at, __search)
      select 'volume-v' || step || '-' || l.id, ${stamp}, ledger_date, ledger_date, item, l.id, sign * quantity, unit, sign * quantity * 2, case when quantity < 0 then 'average' else 'price' end, quantity > 0 and step < 3,
          source_object, source_record, source_line, source_line_number, source_document_number, posted_at, ''
        from ${rows}, (values (1, 1), (2, -1), (3, 1)) s (step, sign) where step = 1 or (quantity > 0 and not (n = 19 and i <= 500));
    -- With the marks of an item that this version has valued before, or the job begins with what it does once after an update.
    insert into erp_item_cost (id, ${stamp}, item, unit, quantity, value, last_value, last_quantity, cost_missing, orders_counted, returns_counted, valued_through)
      select 'volume-c' || id, ${stamp}, id, base_unit, 500, 1000, 1000, 500, false, true, true, now() - interval '10 minutes' from erp_item where id like 'volume-i%';
    insert into erp_sales_margin (id, ${stamp}, margin_date, sales_bill_line, customer, item, quantity, unit, amount, cost, margin, cost_missing, posted_at)
      select 'volume-g' || l.id, l.organization_id, l.created_by, l.updated_by, b.bill_date, l.id, b.customer, l.item, l.quantity, l.unit, 30, 20, 10, false, b.posted_at
        from erp_sales_bill_line l join erp_sales_bill b on b.id = l.sales_bill where not (b.id like 'volume-b20-%' and split_part(b.id, '-', 4)::int < 100)`);
  // Those without a margin were posted last.
  await database.query(`update erp_sales_bill set posted_at = now() - interval '1 hour' + split_part(id, '-', 4)::int * interval '1 second' where id like 'volume-b20-%' and split_part(id, '-', 4)::int < 100`);
  await database.query('analyze');
};
