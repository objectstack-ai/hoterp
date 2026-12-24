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
    insert into erp_stock_balance (id, organization_id, created_by, updated_by, item, warehouse, batch_key, on_hand, unit)
    select 'volume-b' || i || '-' || w, ${stamp}, 'volume-i' || i, 'volume-w' || w, '-', 100, 'H87'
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

const WORK_ORDERS = 10_000;
/** So many are released and have something to do; the others are finished. */
const RELEASED = 500;
const MATERIALS_PER_ORDER = 5;

/**
 * On top of `loadVolume`, the work orders the speed of stage 4 is measured with: 10,000 orders for 10 pieces of the items `V00001` to `V10000`, each with five
 * materials, the operations 10 *Assemble* and 20 *Check*, and an issue of its fifth material. The newest 500 are
 * released and nothing is reported for them; the others are finished, each with a report of both operations. Orders are `VW00001` to `VW10000`, their operations
 * `volume-wa1` and `volume-wc1`. Written past the app, like the volume.
 */
export const loadWorkOrders = async ({ database }: RunningApp) => {
  const [{ stamp }] = await database.query<{ stamp: string }>(
    `select concat_ws(', ', quote_literal(organization_id), quote_literal(keeper), quote_literal(keeper)) as stamp from erp_warehouse where id = 'volume-w1'`,
  );
  const by = 'id, organization_id, created_by, updated_by';
  const orders = `generate_series(1, ${WORK_ORDERS}) o,
    lateral (select o > ${WORK_ORDERS - RELEASED} as live, current_date + ((o - ${WORK_ORDERS - RELEASED}) / 10)::int as due) d,
    lateral (select 'volume-i' || o as product, case when live then 0 else 10 end as done) p`;
  await database.query(`
    insert into erp_work_center (${by}, code, name, hourly_rate, active)
    select 'volume-wc-' || c, ${stamp}, 'VC' || c, 'Volume center ' || c, 36, true from generate_series(1, 10) c`);
  await database.query(`
    insert into erp_work_order (${by}, order_number, revision, first_released_at, status, product, base_unit, bill_makes, quantity, to_make_quantity, made_quantity, open_quantity,
      may_exceed_percent, material_warehouse, product_warehouse, start_on, due_on, last_posted_on, last_line_number)
    select 'volume-wo' || o, ${stamp}, 'VW' || lpad(o::text, 5, '0'), 1, now(), case when live then 'released' else 'finished' end, product, 'H87', 1, 10, 10, done, 10 - done,
      0, 'volume-w1', 'volume-w2', due - 7, due, current_date, ${MATERIALS_PER_ORDER}
    from ${orders}`);
  await database.query(`
    insert into erp_work_order_operation (${by}, work_order, operation_number, name, work_center, reported, released, product, base_unit, due_on, good_quantity, scrapped_quantity,
      minutes_reported, ready_quantity, left_to_do_quantity)
    select 'volume-w' || kind || o, ${stamp}, 'volume-wo' || o, number, name, 'volume-wc-' || (o % 10 + 1), true, true, product, 'H87', due, done, 0, done * 12,
      case when live and kind = 'a' then 10 else 0 end, 10 - done
    from ${orders}, (values ('a', 10, 'Assemble'), ('c', 20, 'Check')) as kinds (kind, number, name)`);
  await database.query(`
    insert into erp_work_order_material (${by}, work_order, line_number, item, base_quantity, base_unit, waste_percent, how_taken, warehouse, planned_quantity, required_quantity,
      issued_quantity, returned_quantity, taken_quantity, used_quantity, owed_quantity, still_needed_quantity, more_than_planned_quantity, released)
    select 'volume-wm' || o || '-' || n, ${stamp}, 'volume-wo' || o, n, 'volume-i' || (o * 7 + n) % ${ITEMS} + 1, 1, 'H87', 0, case when n = 5 then 'by_hand' else 'when_reported' end,
      'volume-w1', 10, 10, case when n = 5 then done else 0 end, 0, case when n = 5 then 0 else done end, done, 0, 10 - done, 0, true
    from ${orders}, generate_series(1, ${MATERIALS_PER_ORDER}) n`);
  await database.query(`
    insert into erp_production_report (${by}, report_number, status, posted_at, work_order, operation, product, base_unit, report_date, good_quantity, scrapped_quantity, minutes, person)
    select 'volume-wr' || kind || o, ${stamp}, 'VR' || kind || o, 'posted', now(), 'volume-wo' || o, 'volume-w' || kind || o, product, 'H87', current_date - 1, 10, 0, 120, created_by
    from ${orders}, (values ('a'), ('c')) as kinds (kind), (select keeper as created_by from erp_warehouse where id = 'volume-w1') k where not live`);
  await database.query(`
    insert into erp_material_issue (${by}, issue_number, kind, status, posted_at, work_order, issue_date, warehouse, last_line_number)
    select 'volume-mi' || o, ${stamp}, 'VI' || o, 'issue', 'posted', now(), 'volume-wo' || o, current_date - 1, 'volume-w1', 1 from ${orders} where not live`);
  await database.query(`
    insert into erp_material_issue_line (${by}, material_issue, line_number, material, item, quantity, unit, base_units_per_unit, base_quantity, base_unit)
    select 'volume-ml' || o || '-w', ${stamp}, 'volume-mi' || o, 1, 'volume-wm' || o || '-5', 'volume-i' || (o * 7 + 5) % ${ITEMS} + 1, 10, 'H87', 1, 10, 'H87' from ${orders} where not live`);
  await database.query('analyze');
};
