import type { RunningApp } from '../kit/app';

const ITEMS = 10_000;
const WAREHOUSES = 5;
const ROWS_PER_BALANCE = 20;

/** Where it is loaded: a running app, or the `atOnce` of its database, for whoever loads several of these beside the job that works out costs. */
type Loaded = { database: Pick<RunningApp['database'], 'query'> };

/**
 * Loads the stock the stage's speed is measured with, or that of fewer `items`: 10,000 items in 5 warehouses, 50,000 balance rows of 100 each, and
 * 1,000,000 ledger rows that add up to them, spread over the last 200 days. Takes about a minute.
 *
 * This is the one place that writes to the database directly, because no other way loads a million rows in a test. It writes what
 * posting would have written. Items are `V00001` to `V10000`, warehouses `W1` to `W5`; `ids` turns a code into a record id.
 */
export const loadVolume = async ({ database }: Loaded, items = ITEMS) => {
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
    from generate_series(1, ${items}) i`);
  await database.query(`
    insert into erp_stock_balance (id, organization_id, created_by, updated_by, item, item_code, warehouse, batch_key, on_hand, usable_here, unit)
    select 'volume-b' || i || '-' || w, ${stamp}, 'volume-i' || i, 'V' || lpad(i::text, 5, '0'), 'volume-w' || w, '-', 100, 100, 'H87'
    from generate_series(1, ${items}) i, generate_series(1, ${WAREHOUSES}) w`);
  // Per balance, one day in ten: 20 in, then 10 out, which leaves 100 after 20 rows. ⛔ With `__search`: a server that starts reads every new row without it, and would be busy with that while a test measures.
  await database.query(`
    insert into erp_stock_ledger (id, organization_id, created_by, updated_by, ledger_date, item, warehouse, quantity, unit, reason,
      source_object, source_record, source_line, source_line_number, source_document_number, posted_by, posted_at, created_at, __search)
    select 'volume-l' || i || '-' || w || '-' || n, ${stamp}, day, 'volume-i' || i, 'volume-w' || w,
      case when n % 2 = 1 then 20 else -10 end, 'H87', case when n % 2 = 1 then 'purchase' else 'sale' end,
      'erp_stock_movement', 'volume-m' || n || '-' || w || '-' || i / 100, 'volume-ml' || i || '-' || w || '-' || n, i % 100 + 1,
      'V' || n || '-' || w || '-' || i / 100, '${person}', day, day, ''
    from generate_series(1, ${items}) i, generate_series(1, ${WAREHOUSES}) w, generate_series(1, ${ROWS_PER_BALANCE}) n,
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
 * What is to bill is written too, or the job that fills it in after an upgrade would write to these lines in the middle of a test, every ten minutes.
 * Orders are `VO00001` to `VO05000`. Written past the app, like the volume.
 */
export const loadOrders = async ({ database }: Loaded) => {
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
      to_replace_quantity, open_quantity, billed_quantity, to_bill_quantity, to_credit_quantity, reserved_quantity)
    select 'volume-ol' || o || '-' || n, ${stamp}, 'volume-o' || o, 'volume-c', n, 'volume-i' || ((o - 1) * ${LINES_PER_ORDER} + n - 1) % ${ITEMS} + 1,
      'volume-w' || case when waits then 5 else o % 4 + 1 end, ${WAITS_FOR}, 'H87', 'H87', 1, ${WAITS_FOR}, 10, 0, ${WAITS_FOR * 10}, current_date + o % 60, true,
      ${WAITS_FOR}, case when waits then 0 else ${WAITS_FOR} end, 0, 0, case when waits then ${WAITS_FOR} else 0 end, 0, case when waits then 0 else ${WAITS_FOR} end, 0,
      case when waits then ${IN_STOCK} else 0 end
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
export const loadWorkOrders = async ({ database }: Loaded) => {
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

/**
 * Loads two trails, for the speed of *Where Did It Go*, after `loadWorkOrders`: batches that one batch went into, level by level. `volume-tb-1` is in 1,000 batches
 * and `volume-tb-2` in 189, which lists some 800 rows, both in 6 levels. Each batch was issued to the order that made the next one, together with another of its level, and a third of it came
 * back. Every third batch was sold as well, and each one of the last level twice.
 */
export const loadTrail = async ({ database }: Loaded) => {
  const [{ stamp }] = await database.query<{ stamp: string }>(
    `select concat_ws(', ', quote_literal(organization_id), quote_literal(keeper), quote_literal(keeper)) as stamp from erp_warehouse where id = 'volume-w1'`,
  );
  const by = 'id, organization_id, created_by, updated_by';
  for (const [trail, sizes] of [[1, [1, 4, 20, 100, 300, 575]], [2, [1, 3, 8, 25, 50, 102]]] as const) {
    // The batches, counted from 1 in the order of their levels; `a` and `b` are the two they were made of.
    await database.query(`
      create temporary table trail as
      with levels as (select ordinality as level, size, sum(size) over (order by ordinality) - size as before from unnest(array[${sizes}]) with ordinality as sizes (size, ordinality))
      select l.before + n as t, l.level, 'volume-i' || (9000 + l.level * 100 + n % 100) as item, l.level = 6 as last,
        case when l.level > 1 then p.before + (n - 1) % p.size + 1 end as a, case when l.level > 1 then p.before + n % p.size + 1 end as b
      from levels l left join levels p on p.level = l.level - 1, lateral generate_series(1, l.size) n;
      update erp_item set batch_tracked = true where id in (select item from trail);
      insert into erp_batch (${by}, item, batch_number, made_on, expires_on)
        select 'volume-tb-' || case when t = 1 then '' else '${trail}-' end || case when t = 1 then ${trail} else t end, ${stamp}, item, 'T${trail}-' || lpad(t::text, 4, '0'), current_date - 20, current_date + 300 from trail;
      create temporary table named as select *, 'volume-tb-' || case when t = 1 then '${trail}' else '${trail}-' || t end as batch, '${trail}-' || t as key from trail;
      insert into erp_work_order (${by}, order_number, revision, first_released_at, status, product, base_unit, bill_makes, quantity, to_make_quantity, made_quantity, open_quantity,
        may_exceed_percent, material_warehouse, product_warehouse, last_posted_on, last_line_number)
        select 'volume-to-' || key, ${stamp}, 'VT${trail}-' || lpad(t::text, 4, '0'), 1, now(), 'finished', item, 'H87', 1, 10, 10, 10, 0, 0, 'volume-w1', 'volume-w1', current_date - 20, 2 from named where level > 1;
      insert into erp_work_order_operation (${by}, work_order, operation_number, name, reported, released, product, base_unit, good_quantity, scrapped_quantity, ready_quantity, left_to_do_quantity)
        select 'volume-tx-' || key, ${stamp}, 'volume-to-' || key, 10, 'Make', true, true, item, 'H87', 10, 0, 0, 0 from named where level > 1;
      insert into erp_production_report (${by}, report_number, status, posted_at, work_order, operation, product, base_unit, report_date, good_quantity, scrapped_quantity, minutes, batch)
        select 'volume-tr-' || key, ${stamp}, 'VT' || key, 'posted', now(), 'volume-to-' || key, 'volume-tx-' || key, item, 'H87', current_date - 20, 10, 0, 60, batch from named where level > 1;
      insert into erp_material_issue (${by}, issue_number, kind, status, posted_at, work_order, issue_date, warehouse, last_line_number)
        select 'volume-ti-' || kind || key, ${stamp}, 'VT' || kind || key, kind, 'posted', now(), 'volume-to-' || key, current_date - 21, 'volume-w1', 2
        from named, (values ('issue'), ('return')) kinds (kind) where level > 1;
      insert into erp_material_issue_line (${by}, material_issue, line_number, item, batch, quantity, unit, base_units_per_unit, base_quantity, base_unit)
        select 'volume-tl-' || kind || made.key || '-' || number, ${stamp}, 'volume-ti-' || kind || made.key, number, source.item, source.batch, amount, 'H87', 1, amount, 'H87'
        from (select *, a as made_of, 1 as number from named union all select *, b, 2 from named where b <> a) made join named source on source.t = made.made_of,
          (values ('issue', 3), ('return', 1)) kinds (kind, amount);
      insert into erp_stock_ledger (${by}, ledger_date, item, warehouse, batch, quantity, unit, reason, source_object, source_record, source_line, source_line_number, source_document_number, posted_by, posted_at)
        select 'volume-ts-' || key || '-' || n, ${stamp}, current_date - 10, item, 'volume-w1', batch, -1, 'H87', 'sale', 'erp_stock_movement', 'volume-m2-1-0', 'volume-ts-' || key || '-' || n, 1,
          'V2-1-0', created_by, now() from named, generate_series(1, 2) n, (select keeper as created_by from erp_warehouse where id = 'volume-w1') k where last or (n = 1 and t % 3 = 0);
      drop table trail, named`);
  }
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
export const loadMaintenance = async ({ database }: Loaded) => {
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

const INSPECTIONS = 100_000;
const CHECKS_PER_INSPECTION = 3;
/** The newest inspections, which nobody has looked at. */
const TO_INSPECT = 2_000;
/** Every tenth that is done has a hold. The newest of these holds, which nobody has decided about. */
const HOLDS = (INSPECTIONS - TO_INSPECT) / 10;
const NOT_DECIDED = 500;

/**
 * On top of `loadVolume`, the inspections the speed of stage 6Q-1 is measured with: 100,000 of 10 pieces each, from 100 suppliers, with 3 checks
 * each. The newest 2,000 are open, one for each of the items `V00001` to `V02000` in `W4`, and have no checks yet. Of every tenth that is
 * done, 2 pieces were rejected: 9,800 holds, the newest 500 not decided. Inspections are `VI000001` to `VI100000`, the plan is `volume-ip`. Written past
 * the app, like the volume.
 */
export const loadInspections = async ({ database }: Loaded) => {
  const [{ stamp, person }] = await database.query<Record<'stamp' | 'person', string>>(
    `select concat_ws(', ', quote_literal(organization_id), quote_literal(keeper), quote_literal(keeper)) as stamp, keeper as person from erp_warehouse where id = 'volume-w1'`,
  );
  const by = 'id, organization_id, created_by, updated_by';
  const done = INSPECTIONS - TO_INSPECT;
  await database.query(`
    insert into erp_supplier (${by}, code, name, currency, active) select 'volume-qs' || s, ${stamp}, 'VQ' || s, 'Volume supplier ' || s, 'USD', true from generate_series(1, 100) s`);
  await database.query(`insert into erp_inspection_plan (${by}, name, responsible, active) values ('volume-ip', ${stamp}, 'Volume plan', '${person}', true)`);
  await database.query(`
    insert into erp_inspection_plan_check (${by}, inspection_plan, position, what, kind)
    select 'volume-ipc' || n, ${stamp}, 'volume-ip', n - 1, 'Look at ' || n, 'yes_or_no' from generate_series(1, ${CHECKS_PER_INSPECTION}) n`);
  await database.query(`
    insert into erp_inspection (${by}, created_at, inspection_number, status, kind, item, warehouse, unit, quantity, supplier, plan, source_object, source_record, source_line,
      source_line_number, source_document_number, inspector, started_at, finished_at, accepted_quantity, rejected_quantity, not_ok_quantity, source_reversed)
    select 'volume-q' || q, ${stamp}, day, 'VI' || lpad(q::text, 6, '0'), case when live then 'open' else 'done' end, 'received', 'volume-i' || item,
      'volume-w' || case when live then 4 else q % 5 + 1 end, 'H87', 10, 'volume-qs' || q % 100 + 1, 'volume-ip', 'erp_purchase_receipt', 'volume-r' || q / 20, 'volume-rl' || q, q % 20 + 1,
      'VR' || q / 20, case when live then null else '${person}' end, case when live then null else day end, case when live then null else day end,
      case when live then null else 10 - bad end, case when live then null else bad end, case when live then null else bad end, false
    from generate_series(1, ${INSPECTIONS}) q,
      lateral (select q > ${done} as live, case when q % 10 = 0 then 2 else 0 end as bad, now() - (${INSPECTIONS} - q) * interval '3 minutes' as day) d,
      lateral (select case when live then q - ${done} else (q - 1) % ${ITEMS} + 1 end as item) i`);
  await database.query(`
    insert into erp_inspection_check (${by}, inspection, position, what, kind, result, device_needed)
    select 'volume-qc' || q || '-' || n, ${stamp}, 'volume-q' || q, n - 1, 'Look at ' || n, 'yes_or_no', case when q % 10 = 0 and n = 1 then 'not_ok' else 'ok' end, false
    from generate_series(1, ${done}) q, generate_series(1, ${CHECKS_PER_INSPECTION}) n`);
  await database.query(`
    insert into erp_hold (${by}, created_at, hold_number, status, kind, item, warehouse, unit, supplier, quantity, left_quantity, not_ok_quantity, reason, what_is_wrong, inspection, responsible)
    select 'volume-h' || h, ${stamp}, finished_at, 'VH' || lpad(h::text, 5, '0'), case when live then 'open' else 'decided' end, 'goods', item, warehouse, unit, supplier,
      2, case when live then 2 else 0 end, 2, 'material', 'A scratch', q.id, '${person}'
    from generate_series(1, ${HOLDS}) h join erp_inspection q on q.id = 'volume-q' || h * 10, lateral (select h > ${HOLDS - NOT_DECIDED} as live) l`);
  // What waits and is held, as posting keeps it.
  await database.query(`
    update erp_stock_balance b set waiting = w.waiting, held = w.held, usable_here = b.on_hand - w.waiting - w.held from (
      select item, warehouse, sum(waiting) as waiting, sum(held) as held from (
        select item, warehouse, quantity as waiting, 0 as held from erp_inspection where status = 'open' and id like 'volume-%'
        union all select item, warehouse, 0, left_quantity from erp_hold where status = 'open' and id like 'volume-%') what group by item, warehouse) w
    where b.item = w.item and b.warehouse = w.warehouse and b.id like 'volume-%'`);
  await database.query('analyze');
};

const BILLS = 100_000;
const LINES_PER_BILL = 5;
/** So many lines of sales orders were delivered and are to bill, and so many the bills of the last four days name. */
const TO_BILL = 3_000;
const LATELY_BILLED = 8_000;
/**
 * On top of `loadOrders`, the money the speed of stage 3 is measured with: what every ledger row is worth and an average for each item, 80,000 bills to customers and 20,000 from suppliers of five lines over the last 200 days,
 * one of a hundred in euros, each with its open item and two entries, what was earned on each line, 20,000 payments, and 3,000 lines of orders that were delivered in the last days and are to bill. The bills to customers of the last four days name 8,000 other lines, delivered before. Everything was posted and valued before. Written past
 * the app, like the volume.
 */
export const loadMoney = async ({ database }: Loaded) => {
  const [{ stamp, person }] = await database.query<{ stamp: string; person: string }>(
    `select concat_ws(', ', quote_literal(organization_id), quote_literal(keeper), quote_literal(keeper)) as stamp, quote_literal(keeper) as person from erp_warehouse where id = 'volume-w1'`,
  );
  const by = 'id, organization_id, created_by, updated_by';
  await database.query(`
    insert into sys_exchange_rate (${by}, currency, effective_date, rate) values ('volume-x', ${stamp}, 'EUR', current_date - 300, 0.8);
    insert into erp_tax_rate (${by}, name, percentage, active) values ('volume-t', ${stamp}, 'Volume', 20, true);
    insert into erp_supplier (${by}, code, name, active) values ('volume-s', ${stamp}, 'VOLUMES', 'Volume', true);
    insert into erp_money_account (${by}, name, kind, currency, active) values ('volume-a', ${stamp}, 'Volume', 'bank', 'USD', true)`);
  await database.query(`
    insert into erp_value_ledger (${by}, value_date, item, stock_ledger, ledger_date, quantity, unit, amount, kind, expected, source_object, source_record, source_line, source_line_number, source_document_number, posted_at)
    select 'volume-v' || id, ${stamp}, ledger_date, item, id, ledger_date, quantity, 'H87', quantity * 10, case when quantity > 0 then 'price' else 'average' end, false, source_object, source_record, source_line, source_line_number, source_document_number, posted_at
    from erp_stock_ledger where id like 'volume-l%'`);
  await database.query(`
    insert into erp_item_cost (${by}, item, unit, quantity, value, last_quantity, last_value, cost_missing, valued_through)
    select 'volume-k' || id, ${stamp}, id, 'H87', 500, 5000, 500, 5000, false, now() from erp_item where id like 'volume-i%'`);

  const bills = `generate_series(1, ${BILLS}) b, lateral (select current_date - 1 - (b % 200) as day, case when b % 100 = 7 then 'EUR' else 'USD' end as currency, case when b % 100 = 7 then 125 else 100 end as company) d`;
  for (const [side, party, owner, item, entry, share] of [['sales', 'customer', 'volume-c', 'receivable', 'receivable', 'b % 5 <> 0'], ['purchase', 'supplier', 'volume-s', 'payable', 'payable', 'b % 5 = 0']]) {
    const bill = `erp_${side}_bill`;
    await database.query(`
      insert into ${bill} (${by}, bill_number, kind, status, ${party}, bill_date, due_date, currency, net, tax, total, company_amount, exchange_rate, posted_at, last_line_number)
      select 'volume-${side}' || b, ${stamp}, 'V' || b, 'bill', 'posted', '${owner}', day, day + 30, currency, 100, 20, 120, company * 1.2, case when currency = 'EUR' then 0.8 else 1 end, day, ${LINES_PER_BILL} from ${bills} where ${share}`);
    await database.query(`
      insert into ${bill}_line (${by}, ${side}_bill, line_number, item, quantity, unit, price, amount, tax_rate, company_amount, exchange_rate, base_quantity, base_unit)
      select 'volume-${side}' || b || '-' || n, ${stamp}, 'volume-${side}' || b, n, 'volume-i' || (b * ${LINES_PER_BILL} + n) % ${ITEMS} + 1, 2, 'H87', 10, 20, 'volume-t', company / ${LINES_PER_BILL}, case when currency = 'EUR' then 0.8 else 1 end, 2, 'H87'
      from ${bills}, generate_series(1, ${LINES_PER_BILL}) n where ${share}`);
    await database.query(`
      insert into ${bill}_tax (${by}, ${side}_bill, tax_rate, percentage, taxed_amount, tax) select 'volume-${side}t' || b, ${stamp}, 'volume-${side}' || b, 'volume-t', 20, 100, 20 from ${bills} where ${share}`);
    await database.query(`
      insert into erp_${item} (${by}, ${party}, source_object, source_record, source_document_number, kind, item_date, due_date, currency, amount, open_amount)
      select 'volume-${item}' || b, ${stamp}, '${owner}', '${bill}', 'volume-${side}' || b, 'V' || b, 'bill', day, day + 30, currency, 120, 20 from ${bills} where ${share}`);
    await database.query(`
      insert into erp_${entry}_entry (${by}, entry_date, ${item}, amount, currency, kind, source_object, source_record, source_document_number, posted_by, posted_at)
      select 'volume-${entry}' || b || '-' || n, ${stamp}, day, 'volume-${item}' || b, case n when 1 then 120 else -100 end, currency, case n when 1 then 'posted' else 'matched' end, '${bill}', 'volume-${side}' || b, 'V' || b, ${person}, day
      from ${bills}, generate_series(1, 2) n where ${share}`);
    await database.query(`
      insert into erp_${party}_payment (${by}, payment_number, kind, status, ${party}, payment_date, money_account, currency, amount, posted_at)
      select 'volume-${party}p' || b, ${stamp}, 'V' || b, '${side === 'sales' ? 'received' : 'paid'}', 'posted', '${owner}', day, 'volume-a', 'USD', 100, day from ${bills} where ${share} and b % 5 in (0, 1) and b % 10 < 5`);
  }

  // ⛔ What was earned on each of these lines too: the job would add 400,000 rows in the middle of a test, every ten minutes.
  await database.query(`
    insert into erp_sales_margin (${by}, sales_bill_line, margin_date, posted_at, customer, item, quantity, unit, amount, cost, margin, cost_missing)
    select 'volume-e' || line.id, ${stamp}, line.id, bill_date, posted_at, customer, item, line.quantity, 'H87', line.company_amount, 20, line.company_amount - 20, false
    from erp_sales_bill_line line join erp_sales_bill bill on bill.id = line.sales_bill where line.id like 'volume-sales%'`);

  // Three lines on each delivery: the first are to bill, the others were billed a week later or more.
  const lines = `(select line.*, (row_number() over (order by line.id))::int as n from erp_sales_order_line line where line.id like 'volume-ol%' and delivered_quantity > 0 order by line.id limit ${TO_BILL + LATELY_BILLED}) line,
    lateral (select n / 3 as delivery, current_date - 1 - case when n / 3 <= ${TO_BILL / 3} then (n / 3) % 30 else 7 + (n / 3) % 20 end as day) d`;
  await database.query(`
    insert into erp_delivery (${by}, delivery_number, customer, warehouse, delivery_date, status, last_line_number)
    select distinct 'volume-d' || delivery, ${stamp}, 'VD' || delivery, 'volume-c', 'volume-w1', day, 'posted', 3 from ${lines}`);
  await database.query(`
    insert into erp_delivery_line (${by}, delivery, line_number, order_line, item, quantity, unit, base_quantity, base_units_per_unit, base_unit)
    select 'volume-dl' || n, ${stamp}, 'volume-d' || delivery, n % 3 + 1, line.id, item, base_quantity, 'H87', base_quantity, 1, 'H87' from ${lines}`);
  await database.query(`
    insert into erp_stock_ledger (${by}, ledger_date, item, warehouse, quantity, unit, reason, source_object, source_record, source_line, source_line_number, source_document_number, posted_by, posted_at)
    select 'volume-dr' || n, ${stamp}, day, item, warehouse, -base_quantity, 'H87', 'sale', 'erp_delivery', 'volume-d' || delivery, 'volume-dl' || n, n % 3 + 1, 'VD' || delivery, ${person}, day from ${lines}`);
  await database.query(`
    insert into erp_value_ledger (${by}, value_date, item, stock_ledger, ledger_date, quantity, unit, amount, kind, expected, source_object, source_record, source_line, source_line_number, source_document_number, posted_at)
    select 'volume-v' || id, ${stamp}, ledger_date, item, id, ledger_date, quantity, 'H87', quantity * 10, 'average', false, source_object, source_record, source_line, source_line_number, source_document_number, posted_at
    from erp_stock_ledger where id like 'volume-dr%'`);
  await database.query(`update erp_sales_order_line set to_bill_quantity = 0, billed_quantity = delivered_quantity where id like 'volume-ol%' and delivered_quantity > 0`);
  await database.query(`update erp_sales_order_line set to_bill_quantity = delivered_quantity, billed_quantity = 0 where id in (select order_line from erp_delivery_line where substr(id, 10)::int <= ${TO_BILL} and id like 'volume-dl%')`);
  await database.query(`
    update erp_sales_bill_line line set order_line = delivered.order_line, base_quantity = delivered.base_quantity
    from (select line.id, (row_number() over (order by line.id))::int + ${TO_BILL} as n from erp_sales_bill_line line join erp_sales_bill bill on bill.id = line.sales_bill where bill.bill_date >= current_date - 4) late
    join erp_delivery_line delivered on delivered.id = 'volume-dl' || late.n where late.id = line.id`);
  await database.query('analyze');
};

/** So many issues of twenty lines name a customer and no order. */
const ISSUES = 500;
/** By the number of a purchase order of twenty lines, up to which of them: came and is not billed; was billed and came in the last four days; is billed and not here; came without a price, so nobody knows its cost. */
const PURCHASES = { not_billed: 100, came_late: 200, not_here: 300, no_cost: 350 };
/** What `loadGoodsToBill` makes of the month in figures. */
export const GOODS_TO_BILL = { delivered: 100_000, received: 300_000, not_here: 200_000 };
/**
 * On top of `loadMoney`, what else a closing has to look at line by line: 10,000 lines of issues with the reason sale that are to bill, one piece each at a price of 10, and 7,000 lines of purchase orders of ten pieces at 10.
 * Everything was posted and valued before. Written past the app, like the volume.
 */
export const loadGoodsToBill = async ({ database }: Loaded) => {
  const [{ stamp, person }] = await database.query<{ stamp: string; person: string }>(
    `select concat_ws(', ', quote_literal(organization_id), quote_literal(keeper), quote_literal(keeper)) as stamp, quote_literal(keeper) as person from erp_warehouse where id = 'volume-w1'`,
  );
  const by = 'id, organization_id, created_by, updated_by';
  const ledger = (id: string, day: string, item: string, quantity: string, reason: string, object: string, document: string, line: string, number: string, from: string) => database.query(`
    insert into erp_stock_ledger (${by}, ledger_date, item, warehouse, quantity, unit, reason, source_object, source_record, source_line, source_line_number, source_document_number, posted_by, posted_at)
    select ${id}, ${stamp}, ${day}, ${item}, 'volume-w1', ${quantity}, 'H87', '${reason}', '${object}', ${document}, ${line}, n, ${number}, ${person}, ${day} from ${from}`);
  const worth = (rows: string, kind: string) => database.query(`
    insert into erp_value_ledger (${by}, value_date, item, stock_ledger, ledger_date, quantity, unit, amount, kind, expected, source_object, source_record, source_line, source_line_number, source_document_number, posted_at)
    select 'volume-v' || id, ${stamp}, ledger_date, item, id, ledger_date, quantity, 'H87', quantity * 10, ${kind}, false, source_object, source_record, source_line, source_line_number, source_document_number, posted_at
    from erp_stock_ledger where id like '${rows}'`);

  await database.query(`
    insert into erp_sales_price (${by}, item, unit, currency, customer_key, valid_from, price) select 'volume-sp' || i, ${stamp}, 'volume-i' || i, 'H87', 'USD', '-', current_date - 300, 10 from generate_series(1, ${ITEMS}) i`);
  const issues = `generate_series(1, ${ISSUES}) g, lateral (select current_date - 1 - g % 30 as day) d`;
  await database.query(`
    insert into erp_stock_movement (${by}, movement_number, status, movement_type, reason, movement_date, from_warehouse, customer, posted_at, last_line_number)
    select 'volume-g' || g, ${stamp}, 'VG' || g, 'posted', 'issue', 'sale', day, 'volume-w1', 'volume-c', day, 20 from ${issues}`);
  const issued = `${issues}, generate_series(1, 20) n, lateral (select 'volume-i' || (g - 1) * 20 + n as item) i`;
  await database.query(`
    insert into erp_stock_movement_line (${by}, stock_movement, line_number, item, quantity, unit, base_units_per_unit, base_quantity, billed_quantity, to_bill_quantity, not_here_quantity, customer)
    select 'volume-gl' || g || '-' || n, ${stamp}, 'volume-g' || g, n, item, 1, 'H87', 1, 1, 0, 1, 0, 'volume-c' from ${issued}`);
  await ledger(`'volume-gr' || g || '-' || n`, 'day', 'item', '-1', 'sale', 'erp_stock_movement', `'volume-g' || g`, `'volume-gl' || g || '-' || n`, `'VG' || g`, issued);
  await worth('volume-gr%', `'average'`);

  const { not_billed, came_late, not_here, no_cost } = PURCHASES;
  const orders = `generate_series(1, ${no_cost}) p, lateral (select p <= ${came_late} or p > ${not_here} as came, p > ${not_billed} and p <= ${not_here} as billed, p > ${not_here} as no_price,
    current_date - 1 - case when p <= ${not_billed} then p % 30 when p <= ${came_late} then p % 4 else 10 + p % 20 end as day) d`;
  const bought = `${orders}, generate_series(1, 20) n, lateral (select 'volume-i' || p * 20 + n as item) i`;
  await database.query(`
    insert into erp_purchase_order (${by}, order_number, supplier, order_date, currency, warehouse, status, revision, first_confirmed_at, last_line_number)
    select 'volume-po' || p, ${stamp}, 'VP' || p, 'volume-s', current_date - 40, 'USD', 'volume-w1', 'confirmed', 1, current_date - 40, 20 from ${orders}`);
  await database.query(`
    insert into erp_purchase_order_line (${by}, purchase_order, supplier, line_number, item, warehouse, quantity, unit, base_unit, base_units_per_unit, base_quantity, price, discount, amount, confirmed,
      ordered_quantity, delivered_quantity, returned_quantity, to_replace_quantity, open_quantity, billed_quantity, to_bill_quantity, to_credit_quantity, not_here_quantity)
    select 'volume-pl' || p || '-' || n, ${stamp}, 'volume-po' || p, 'volume-s', n, item, 'volume-w1', 10, 'H87', 'H87', 1, 10, case when no_price then null else 10 end, 0, case when no_price then null else 100 end, true,
      10, case when came then 10 else 0 end, 0, 0, case when came then 0 else 10 end, case when billed then 10 else 0 end, case when billed then 0 else 10 end, 0, case when came then 0 else 10 end from ${bought}`);
  await database.query(`
    insert into erp_purchase_receipt (${by}, receipt_number, kind, supplier, warehouse, receipt_date, status, posted_at, last_line_number)
    select 'volume-pr' || p, ${stamp}, 'VR' || p, 'receipt', 'volume-s', 'volume-w1', day, 'posted', day, 20 from ${orders} where came`);
  await database.query(`
    insert into erp_purchase_receipt_line (${by}, purchase_receipt, line_number, order_line, item, quantity, unit, base_quantity, base_units_per_unit, base_unit)
    select 'volume-pc' || p || '-' || n, ${stamp}, 'volume-pr' || p, n, 'volume-pl' || p || '-' || n, item, 10, 'H87', 10, 1, 'H87' from ${bought} where came`);
  await ledger(`'volume-pg' || case when no_price then 'n' when billed then 'b' else 'e' end || p || '-' || n`, 'day', 'item', '10', 'purchase', 'erp_purchase_receipt', `'volume-pr' || p`, `'volume-pc' || p || '-' || n`, `'VR' || p`, `${bought} where came`);
  await worth('volume-pg%', `case when id like 'volume-pgn%' then 'average' else 'price' end`);
  await database.query(`update erp_value_ledger set expected = true where id like 'volume-vvolume-pge%'`);
  await database.query(`
    insert into erp_purchase_bill (${by}, bill_number, kind, status, supplier, bill_date, due_date, currency, net, tax, total, company_amount, exchange_rate, posted_at, last_line_number)
    select 'volume-pb' || p, ${stamp}, 'VPB' || p, 'bill', 'posted', 'volume-s', current_date - 38, current_date - 8, 'USD', 2000, 0, 2000, 2000, 1, current_date - 38, 20 from ${orders} where billed`);
  await database.query(`
    insert into erp_purchase_bill_line (${by}, purchase_bill, line_number, order_line, item, quantity, unit, price, amount, company_amount, exchange_rate, base_quantity, base_unit)
    select 'volume-pb' || p || '-' || n, ${stamp}, 'volume-pb' || p, n, 'volume-pl' || p || '-' || n, item, 10, 'H87', 10, 100, 100, 1, 10, 'H87' from ${bought} where billed`);
  await database.query('analyze');
};

/**
 * On top of all of the above, what is still missing for every number to be what its source gives: a delivery for each line of an order that says it was delivered, a bill for each that says it was billed, a movement with its line
 * for each row of the ledger that `loadVolume` wrote, 1,000,000 of them, and a receipt long ago of whatever a place is short of. A check of what is kept then finds nothing. Written past the app, like the volume.
 */
export const loadPapers = async ({ database }: Loaded) => {
  await database.query(`
    create unlogged table volume_left as select line.*, (row_number() over (order by id))::int as n from erp_sales_order_line line where delivered_quantity > 0 and id like 'volume-%' and not exists (select from erp_delivery_line d where d.order_line = line.id)`);
  await database.query(`
    insert into erp_delivery (id, organization_id, created_by, updated_by, delivery_number, customer, warehouse, delivery_date, status, posted_at, last_line_number)
      select distinct on (n / 20, warehouse) 'volume-y' || n / 20 || warehouse, organization_id, created_by, created_by, 'VY' || n / 20 || warehouse, 'volume-c', warehouse, current_date - 40, 'posted', current_date - 40, 20 from volume_left`);
  await database.query(`
    insert into erp_delivery_line (id, organization_id, created_by, updated_by, delivery, line_number, order_line, item, quantity, unit, base_quantity, base_units_per_unit, base_unit)
      select 'volume-yl' || n, organization_id, created_by, created_by, 'volume-y' || n / 20 || warehouse, n % 20 + 1, id, item, delivered_quantity, base_unit, delivered_quantity, 1, base_unit from volume_left`);
  await database.query(`
    insert into erp_stock_ledger (id, organization_id, created_by, updated_by, ledger_date, item, warehouse, quantity, unit, reason, source_object, source_record, source_line, source_line_number, source_document_number, posted_by, posted_at, created_at, __search)
      select 'volume-yr' || n, organization_id, created_by, created_by, current_date - 40, item, warehouse, -delivered_quantity, base_unit, 'sale', 'erp_delivery', 'volume-y' || n / 20 || warehouse, 'volume-yl' || n, n % 20 + 1, 'VY' || n / 20 || warehouse, created_by, current_date - 40, current_date - 40, '' from volume_left`);
  await database.query(`
    update erp_sales_bill_line b set order_line = o.id, base_quantity = o.billed_quantity
      from (select line.*, row_number() over (order by id) as n from erp_sales_order_line line where billed_quantity > 0 and not exists (select from erp_sales_bill_line x where x.order_line = line.id)) o,
        (select id, row_number() over (order by id) as n from erp_sales_bill_line where order_line is null and id like 'volume-%') free where free.n = o.n and b.id = free.id`);
  await database.query(`
    insert into erp_stock_movement (id, organization_id, created_by, updated_by, movement_number, status, movement_type, reason, movement_date, from_warehouse, to_warehouse, posted_at, last_line_number)
      select source_record, min(organization_id), min(created_by), min(created_by), min(source_document_number), 'posted', case when min(quantity) > 0 then 'receipt' else 'issue' end, min(reason), min(ledger_date), case when min(quantity) < 0 then min(warehouse) end, case when min(quantity) > 0 then min(warehouse) end, min(posted_at), 100
      from erp_stock_ledger where id like 'volume-l%' group by source_record`);
  await database.query(`
    insert into erp_stock_movement_line (id, organization_id, created_by, updated_by, stock_movement, line_number, item, quantity, unit, base_units_per_unit, base_quantity, billed_quantity, to_bill_quantity, not_here_quantity)
      select source_line, organization_id, created_by, created_by, source_record, source_line_number, item, abs(quantity), unit, 1, abs(quantity), 0, 0, 0 from erp_stock_ledger where id like 'volume-l%'`);
  await database.query(`
    insert into erp_value_ledger (id, organization_id, created_by, updated_by, value_date, item, stock_ledger, ledger_date, quantity, unit, amount, kind, expected, source_object, source_record, source_line, source_line_number, source_document_number, posted_at)
      select 'volume-v' || id, organization_id, created_by, created_by, ledger_date, item, id, ledger_date, quantity, unit, quantity * 10, 'average', false, source_object, source_record, source_line, source_line_number, source_document_number, posted_at from erp_stock_ledger where id like 'volume-yr%'`);
  // `loadMoney` gives a delivery one warehouse and its rows of the ledger several.
  await database.query(`update erp_stock_ledger set warehouse = 'volume-w1' where id like 'volume-dr%' and warehouse <> 'volume-w1'`);
  await database.query(`
    insert into erp_stock_ledger (id, organization_id, created_by, updated_by, ledger_date, item, warehouse, batch, quantity, unit, reason, source_object, source_record, source_line, source_line_number, source_document_number, posted_by, posted_at, created_at, __search)
      select 'volume-x' || b.id, b.organization_id, b.created_by, b.created_by, current_date - 300, b.item, b.warehouse, b.batch, b.on_hand - coalesce(l.total, 0), b.unit, 'found', 'erp_stock_movement', 'volume-x', 'volume-x' || b.id, 1, 'VX', b.created_by, current_date - 300, current_date - 300, ''
      from erp_stock_balance b left join (select item, warehouse, sum(quantity) as total from erp_stock_ledger group by 1, 2) l using (item, warehouse) where b.id like 'volume-%' and b.on_hand <> coalesce(l.total, 0)`);
  await database.query(`
    insert into erp_value_ledger (id, organization_id, created_by, updated_by, value_date, item, stock_ledger, ledger_date, quantity, unit, amount, kind, expected, source_object, source_record, source_line, source_line_number, source_document_number, posted_at)
      select 'volume-v' || id, organization_id, created_by, created_by, ledger_date, item, id, ledger_date, quantity, unit, quantity * 10, 'price', false, source_object, source_record, source_line, source_line_number, source_document_number, posted_at from erp_stock_ledger where id like 'volume-x%'`);
  await database.query(`
    update erp_item_cost c set quantity = v.quantity, value = v.amount from (select item, sum(quantity) as quantity, sum(amount) as amount from erp_value_ledger group by 1) v where v.item = c.item and c.id like 'volume-%'`);
  await database.query(`drop table volume_left`);
  await database.query('analyze');
};
