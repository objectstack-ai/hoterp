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
