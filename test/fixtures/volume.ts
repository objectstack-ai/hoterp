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

const MACHINES = 2_000;
const PLANS = 5_000;
const STEPS_PER_PLAN = 8;
const PARTS_PER_PLAN = 2;
const JOBS = 100_000;
const STEPS_PER_JOB = 2;
/** The plans that have an unfinished job, and the machines with an open repair. */
const PLANS_AT_WORK = 1_000;
const REPAIRS = 500;

/**
 * The maintenance that the speed of stage 6E-1 is measured with: 2,000 machines `VM0001` to `VM2000`, 5,000 plans of 8 steps and 2 parts, 100,000 jobs of
 * 2 steps, and 10,000 standstills. Nothing is due and all that is overdue is marked, so the maintenance check finds nothing new. 1,500 jobs are
 * unfinished. It needs a machine, whose organization and responsible person it takes, and an item. Jobs are `VJ000001` to `VJ100000`. Written past
 * the app, like the volume above.
 */
export const loadMaintenance = async ({ database }: RunningApp) => {
  const [{ stamp, person, item, unit }] = await database.query<Record<'stamp' | 'person' | 'item' | 'unit', string>>(`
    select concat_ws(', ', quote_literal(machine.organization_id), quote_literal(responsible), quote_literal(responsible)) as stamp, responsible as person,
      item.id as item, base_unit as unit
    from erp_equipment machine, erp_item item where item.active and item.kind <> 'service' order by item.code limit 1`);
  await database.query(`
    insert into erp_equipment (id, organization_id, created_by, updated_by, code, name, responsible, active)
    select 'volume-m' || m, ${stamp}, 'VM' || lpad(m::text, 4, '0'), 'Machine ' || m, '${person}', true from generate_series(1, ${MACHINES}) m`);
  await database.query(`
    insert into erp_maintenance_plan (id, organization_id, created_by, updated_by, equipment, name, instructions, every, every_unit, counted_from, first_due_on, days_before,
      certificate_required, active, next_due_on, last_done_on)
    select 'volume-p' || p, ${stamp}, 'volume-m' || (p - 1) % ${MACHINES} + 1, 'Service ' || p, 'As in the manual of the maker.', 3, 'months', 'when_done', current_date - 1000, 7,
      false, true, current_date + 8 + p % 80, current_date + 8 + p % 80 - interval '3 months'
    from generate_series(1, ${PLANS}) p`);
  await database.query(`
    insert into erp_maintenance_plan_step (id, organization_id, created_by, updated_by, maintenance_plan, position, what)
    select 'volume-ps' || p || '-' || n, ${stamp}, 'volume-p' || p, n - 1, 'Check ' || n from generate_series(1, ${PLANS}) p, generate_series(1, ${STEPS_PER_PLAN}) n`);
  await database.query(`
    insert into erp_maintenance_plan_part (id, organization_id, created_by, updated_by, maintenance_plan, position, item, quantity, unit)
    select 'volume-pp' || p || '-' || n, ${stamp}, 'volume-p' || p, n - 1, '${item}', 1, '${unit}' from generate_series(1, ${PLANS}) p, generate_series(1, ${PARTS_PER_PLAN}) n`);
  // The last ones are repairs that nobody has begun, one in five of them overdue. Before them, each plan has its jobs in turn, the newest of some being open.
  await database.query(`
    insert into erp_maintenance_job (id, organization_id, created_by, updated_by, created_at, job_number, status, kind, equipment, subject, plan, plan_job_number, due_on, overdue,
      overdue_since, planned_for, assigned_to, waiting_for, work_done, hours_worked, done_on, cancelled_when_due, machine_stands_still)
    select 'volume-j' || j, ${stamp}, day, 'VJ' || lpad(j::text, 6, '0'), case when unfinished then 'open' else 'done' end, case when repair then 'repair' else 'maintenance' end,
      'volume-m' || (j - 1) % ${MACHINES} + 1, 'Work ' || j, case when repair then null else 'volume-p' || p end, case when repair then null else (j - 1) / ${PLANS} + 1 end,
      day, repair and j % 5 = 0, case when repair and j % 5 = 0 then now() end, day, '${person}', 'nothing', case when unfinished then null else 'Done.' end,
      case when unfinished then null else 1 end, case when unfinished then null else day end, false, false
    from generate_series(1, ${JOBS}) j,
      lateral (select (j - 1) % ${PLANS} + 1 as p, j > ${JOBS - REPAIRS} as repair, j > ${JOBS - REPAIRS - PLANS_AT_WORK} as unfinished) which,
      lateral (select case when repair then current_date + case when j % 5 = 0 then -1 else j % 30 end when unfinished then current_date + 8 + p % 80
        else current_date - (${JOBS} - j) / 100 - 1 end as day) dates`);
  await database.query(`
    insert into erp_maintenance_job_step (id, organization_id, created_by, updated_by, maintenance_job, position, what, result, copied)
    select 'volume-js' || j || '-' || n, ${stamp}, 'volume-j' || j, n - 1, 'Check ' || n, case when j <= ${JOBS - REPAIRS - PLANS_AT_WORK} then 'ok' end, true
    from generate_series(1, ${JOBS}) j, generate_series(1, ${STEPS_PER_JOB}) n`);
  await database.query(`
    insert into erp_equipment_standstill (id, organization_id, created_by, updated_by, equipment, started_at, ended_at, cause, hours)
    select 'volume-s' || m || '-' || n, ${stamp}, 'volume-m' || m, day, day + interval '2 hours', 'breakdown', 2
    from generate_series(1, ${MACHINES}) m, generate_series(1, 5) n, lateral (select date_trunc('minute', now()) - n * interval '60 days' as day) d`);
  await database.query('analyze');
  return {
    /** Lets so many plans fall due today that have no unfinished job, on as many machines. */
    fallDue: (plans: number) => database.query(`update erp_maintenance_plan set next_due_on = current_date where id in (
      select 'volume-p' || p from generate_series(1, ${MACHINES}) p order by p limit ${plans})`),
  };
};
