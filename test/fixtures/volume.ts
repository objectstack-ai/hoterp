import type { RunningApp } from '../kit/app';

const ITEMS = 10_000;
const WAREHOUSES = 5;
const ROWS_PER_BALANCE = 20;

/**
 * Loads the stock the stage's speed is measured with: 10,000 items in 5 warehouses, 50,000 balance rows of 100 each, and
 * 1,000,000 ledger rows that add up to them, spread over the last 200 days. Takes about a minute.
 *
 * This is the one place that writes to the database directly, because no other way loads a million rows in a test. It writes what
 * posting would have written. Items are `V00001` to `V10000`, warehouses `W1` to `W5`; `ids` turns a code into a record id.
 */
export const loadVolume = async ({ database }: RunningApp) => {
  const [{ organization, person }] = await database.query<{ organization: string; person: string }>(
    'select organization_id as organization, keeper as person from erp_warehouse limit 1',
  );
  const stamp = `'${organization}', '${person}', '${person}'`;
  await database.query(`
    insert into erp_warehouse (id, organization_id, created_by, updated_by, code, name, keeper, active)
    select 'volume-w' || w, ${stamp}, 'W' || w, 'Warehouse ' || w, '${person}', true from generate_series(1, ${WAREHOUSES}) w`);
  await database.query(`
    insert into erp_item (id, organization_id, created_by, updated_by, code, name, base_unit, decimals, batch_tracked, active)
    select 'volume-i' || i, ${stamp}, 'V' || lpad(i::text, 5, '0'), 'Volume item ' || i, 'H87', 0, false, true
    from generate_series(1, ${ITEMS}) i`);
  await database.query(`
    insert into erp_stock_balance (id, organization_id, created_by, updated_by, item, item_code, warehouse, batch_key, on_hand, unit)
    select 'volume-b' || i || '-' || w, ${stamp}, 'volume-i' || i, 'V' || lpad(i::text, 5, '0'), 'volume-w' || w, '-', 100, 'H87'
    from generate_series(1, ${ITEMS}) i, generate_series(1, ${WAREHOUSES}) w`);
  // Per balance, one day in ten: 20 in, then 10 out, which leaves 100 after 20 rows.
  await database.query(`
    insert into erp_stock_ledger (id, organization_id, created_by, updated_by, ledger_date, item, warehouse, quantity, unit, reason,
      source_object, source_record, source_line, source_line_number, source_document_number, posted_by, posted_at, created_at)
    select 'volume-l' || i || '-' || w || '-' || n, ${stamp}, day, 'volume-i' || i, 'volume-w' || w,
      case when n % 2 = 1 then 20 else -10 end, 'H87', case when n % 2 = 1 then 'purchase' else 'sale' end,
      'erp_stock_movement', 'volume-m' || n || '-' || w || '-' || i / 100, 'volume-ml' || i || '-' || w || '-' || n, i % 100 + 1,
      'V' || n || '-' || w || '-' || i / 100, '${person}', day, day
    from generate_series(1, ${ITEMS}) i, generate_series(1, ${WAREHOUSES}) w, generate_series(1, ${ROWS_PER_BALANCE}) n,
      lateral (select current_date - 10 * (${ROWS_PER_BALANCE} - n) - 1 as day) d`);
  await database.query('analyze');
  return {
    item: (code: string) => `volume-i${Number(code.slice(1))}`,
    warehouse: (code: string) => `volume-w${code.slice(1)}`,
  };
};

const ORDERS = 5_000;
const LINES_PER_ORDER = 20;
/** What the 5,000 waiting lines want of each item in `W5`, and what of it is reserved for them: all that is there. */
const WAITS_FOR = 150;
const IN_STOCK = 100;

/**
 * On top of `loadVolume`, the orders the speed of stage 2 is measured with: 5,000 sales orders of 20 lines. Of these 100,000 lines 5,000 wait: the
 * first 250 orders are confirmed and want 150 of the items `V00001` to `V05000` in `W5`, one line for each item, where 100 are on hand and all are
 * reserved for them. The other orders are confirmed, delivered and have nothing open; their items and warehouses are spread over the volume.
 * Orders are `VO00001` to `VO05000`. Written past the app, like the volume.
 */
export const loadOrders = async ({ database }: RunningApp) => {
  const [{ stamp }] = await database.query<{ stamp: string }>(
    `select concat_ws(', ', quote_literal(organization_id), quote_literal(keeper), quote_literal(keeper)) as stamp from erp_warehouse where id = 'volume-w1'`,
  );
  await database.query(`
    insert into erp_customer (id, organization_id, created_by, updated_by, code, name, active) values ('volume-c', ${stamp}, 'VOLUME', 'Volume', true)`);
  await database.query(`
    insert into erp_sales_order (id, organization_id, created_by, updated_by, order_number, customer, order_date, currency, warehouse, reserve_stock, status, delivered,
      revision, first_confirmed_at, last_line_number, created_at)
    select 'volume-o' || o, ${stamp}, 'VO' || lpad(o::text, 5, '0'), 'volume-c', day, 'USD', 'volume-w5', 'when_confirmed', 'confirmed',
      case when o <= 250 then 'nothing' else 'all' end, 1, day, ${LINES_PER_ORDER}, day
    from generate_series(1, ${ORDERS}) o, lateral (select now() - (${ORDERS} - o) * interval '1 hour' as day) d`);
  await database.query(`
    insert into erp_sales_order_line (id, organization_id, created_by, updated_by, sales_order, customer, line_number, item, warehouse, quantity, unit, base_unit,
      base_units_per_unit, base_quantity, price, discount, amount, promised_on, confirmed, ordered_quantity, delivered_quantity, returned_quantity,
      to_replace_quantity, open_quantity, billed_quantity, reserved_quantity)
    select 'volume-ol' || o || '-' || n, ${stamp}, 'volume-o' || o, 'volume-c', n, 'volume-i' || ((o - 1) * ${LINES_PER_ORDER} + n - 1) % ${ITEMS} + 1,
      'volume-w' || case when waits then 5 else o % 4 + 1 end, ${WAITS_FOR}, 'H87', 'H87', 1, ${WAITS_FOR}, 10, 0, ${WAITS_FOR * 10}, current_date + o % 60, true,
      ${WAITS_FOR}, case when waits then 0 else ${WAITS_FOR} end, 0, 0, case when waits then ${WAITS_FOR} else 0 end, 0, case when waits then ${IN_STOCK} else 0 end
    from generate_series(1, ${ORDERS}) o, generate_series(1, ${LINES_PER_ORDER}) n, lateral (select (o - 1) * ${LINES_PER_ORDER} + n <= 5000 as waits) w`);
  await database.query('analyze');
};
