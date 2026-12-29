import type { RunningApp } from '../kit/app';

const ITEMS = 10_000;
const DAYS = 3_650;
/**
 * How many ledger rows each item has: in a real company a few items are in nearly every document. The first 5 items have 430,000 rows each, some 170 on a working day,
 * the next 95 have 40,000, the next 900 have 3,000 and the other 9,000 have 150. The first hundred, 1 % of the items, have 60 % of the 10,000,000 rows.
 */
export const ROWS = [
  { from: 1, to: 5, rows: 430_000 },
  { from: 6, to: 100, rows: 40_000 },
  { from: 101, to: 1_000, rows: 3_000 },
  { from: 1_001, to: ITEMS, rows: 150 },
];
/** Of these the stock is kept in batches: 100 for each item, one after the other, of which the last three are in stock. */
export const IN_BATCHES = { from: 6, to: 15 };
const BATCHES = 100;
/** The first warehouse has six rows of ten. */
const SHARES = [0.6, 0.1, 0.1, 0.1, 0.1];

/**
 * Loads the stock of a large company after ten years: 10,000 items in 5 warehouses and 10,000,000 rows of the stock ledger that add up to the balances, each with its row of the value ledger and an average for each item,
 * and the 500,000 movements that they name, without their lines. Takes about seven minutes and 12 GB.
 *
 * As `loadVolume` of `volume.ts`, with the same codes, it writes to the database directly what posting would have written. Two things are otherwise there: every item has as many rows as every other, and the rows of an item lie beside each
 * other on the disk. Here they lie in the order in which they were posted, mixed with those of all other items, and their ids are in no order, as those of the app.
 */
export const loadTenYears = async ({ database }: RunningApp) => {
  const [{ organization, person }] = await database.query<{ organization: string; person: string }>(
    'select organization_id as organization, keeper as person from erp_warehouse limit 1',
  );
  const stamp = `'${organization}', '${person}', '${person}'`;
  const by = 'id, organization_id, created_by, updated_by';
  const code = (i: string) => `'V' || lpad(${i}::text, 5, '0')`;
  await database.query(`
    insert into erp_warehouse (${by}, code, name, keeper, active) select 'volume-w' || w, ${stamp}, 'W' || w, 'Warehouse ' || w, '${person}', true from generate_series(1, ${SHARES.length}) w;
    insert into erp_item (${by}, code, name, base_unit, decimals, batch_tracked, active)
      select 'volume-i' || i, ${stamp}, ${code('i')}, 'Volume item ' || i, 'H87', 0, i between ${IN_BATCHES.from} and ${IN_BATCHES.to}, true from generate_series(1, ${ITEMS}) i;
    insert into erp_batch (${by}, item, batch_number)
      select 'volume-b' || i || '-' || b, ${stamp}, 'volume-i' || i, 'B' || b from generate_series(${IN_BATCHES.from}, ${IN_BATCHES.to}) i, generate_series(0, ${BATCHES - 1}) b;
    analyze erp_item, erp_batch`);

  // One in ten brings 90 in and the nine after it take 10 each. What is in stock came with the first of them, or with the first of a batch. So no day ends below zero.
  await database.query(`
    set work_mem = '1GB';
    create unlogged table ten_years as
    with rows as (
      select i, w, k, k / 10 * ${BATCHES} / (n / 10) as b, i between ${IN_BATCHES.from} and ${IN_BATCHES.to} as batched, k % 10 = 0 as came, floor((k + 0.5) * ${DAYS} / n)::int as day, (k + 0.5) * ${DAYS} / n % 1 as hour
      from (values ${ROWS.map(({ from, to, rows }) => `(${from}, ${to}, ${rows})`).join(', ')}) as sizes (first, last, rows), generate_series(first, last) i,
        unnest(array[${SHARES}]) with ordinality as shares (share, w), lateral (select (rows * share)::int as n) size, generate_series(0, n - 1) k
    ), placed as (
      select *, came and case when batched then b >= ${BATCHES - 3} and k / 10 * ${BATCHES} % (max(k) over (partition by i, w) / 10 + 1) < ${BATCHES} else k = 0 end as stays,
        (row_number() over (partition by w, came, day order by hour, i) - 1) as place from rows
    )
    select i, 'volume-i' || i as item, 'volume-w' || w as warehouse, case when batched then 'volume-b' || i || '-' || b end as batch, came,
      case when stays then 1090 when came then 90 else -10 end as quantity, current_date - ${DAYS} + day as day, place % 20 + 1 as line,
      'volume-m' || w || case when came then 'r' else 'i' end || day || '-' || place / 20 as document,
      (current_date - ${DAYS} + day) + interval '8 hours' + min(hour) over (partition by w, came, day, place / 20) * interval '10 hours' as at
    from placed;
    analyze ten_years`);

  await database.query(`
    insert into erp_stock_balance (${by}, item, item_code, warehouse, batch, batch_key, on_hand, usable_here, unit)
      select substr(md5(item || warehouse || coalesce(batch, '')), 1, 20), ${stamp}, item, ${code('i')}, warehouse, batch, coalesce(batch, '-'), sum(quantity), sum(quantity), 'H87' from ten_years group by i, item, warehouse, batch;
    insert into erp_stock_movement (${by}, movement_number, movement_type, reason, status, movement_date, from_warehouse, to_warehouse, posted_at, created_at)
      select distinct on (document) document, ${stamp}, upper(substr(document, 8)), case when came then 'receipt' else 'issue' end, case when came then 'purchase' else 'sale' end, 'posted', day,
        case when not came then warehouse end, case when came then warehouse end, at, at from ten_years order by document;
    insert into erp_item_cost (${by}, item, unit, quantity, value, last_quantity, last_value, cost_missing, orders_counted, valued_through)
      select 'volume-k' || i, ${stamp}, item, 'H87', sum(quantity), sum(quantity) * 10, sum(quantity), sum(quantity) * 10, false, true, now() from ten_years group by i, item`);

  // The indexes are made anew afterwards, which takes a tenth of the time.
  const LEDGERS = ['erp_stock_ledger', 'erp_value_ledger'];
  const indexes = await database.query<{ name: string; made: string }>(
    `select indexname as name, indexdef as made from pg_indexes where tablename in ('${LEDGERS.join(`', '`)}') and indexname not in (select conname from pg_constraint)`);
  if (indexes.length) await database.query(`drop index ${indexes.map(({ name }) => `"${name}"`).join(', ')}`);
  await database.query(`
    set work_mem = '1GB';
    insert into erp_stock_ledger (${by}, ledger_date, item, warehouse, batch, quantity, unit, reason, source_object, source_record, source_line, source_line_number, source_document_number, posted_by, posted_at, created_at, __search)
      select substr(md5('l' || document || '/' || line), 1, 20), ${stamp}, day, item, warehouse, batch, quantity, 'H87', case when came then 'purchase' else 'sale' end, 'erp_stock_movement', document,
        substr(md5('m' || document || '/' || line), 1, 20), line, upper(substr(document, 8)), '${person}', at, at, '' from ten_years order by at, document, line;
    drop table ten_years`);
  await database.query(`
    insert into erp_value_ledger (${by}, value_date, ledger_date, item, stock_ledger, quantity, unit, amount, kind, expected, source_object, source_record, source_line, source_line_number, source_document_number, posted_at, created_at, __search)
      select substr(md5('v' || id), 1, 20), ${stamp}, ledger_date, ledger_date, item, id, quantity, unit, quantity * 10, case when quantity < 0 then 'average' else 'price' end, false,
        source_object, source_record, source_line, source_line_number, source_document_number, posted_at, posted_at, '' from erp_stock_ledger where source_record like 'volume-m%'`);
  for (const { made } of indexes) await database.query(`set maintenance_work_mem = '1GB'; ${made}`);
  await database.query('vacuum analyze');
  return {
    item: (n: number) => `volume-i${n}`,
    warehouse: (n: number) => `volume-w${n}`,
  };
};
