import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { runCosts } from '../../costs/costs-office';
import { timedRun } from './timed-run';

/** One item that moves very often: the job reads all its rows at once when it values it for the first time. Written past the app, like the volume. */
describe('an item with very many rows', () => {
  let room: Awaited<ReturnType<typeof runCosts>>;
  const query = <Row,>(sql: string) => room.app.database.query<Row>(sql);
  beforeAll(async () => { room = await runCosts(); }, 300_000);
  afterAll(() => room?.close());

  it.each([5_000, 20_000, 50_000])('%i of them', async (rows) => {
    const [{ organization, person }] = await query<{ organization: string; person: string }>('select organization_id as organization, keeper as person from erp_warehouse limit 1');
    const [item, stamp] = [`many-${rows}`, `'${organization}', '${person}', '${person}'`];
    // In every ten 100 come in, at 3 to 7 each, and 10 go out nine times.
    await query(`
      insert into erp_item (id, organization_id, created_by, updated_by, code, name, base_unit, decimals, batch_tracked, active) values ('${item}', ${stamp}, 'MANY-${rows}', 'Many', 'H87', 0, false, true);
      insert into erp_stock_ledger (id, organization_id, created_by, updated_by, ledger_date, item, warehouse, quantity, unit, reason, source_object, source_record, source_line, source_line_number, source_document_number, posted_by, posted_at, created_at)
        select '${item}-' || i, ${stamp}, day, '${item}', (select id from erp_warehouse limit 1), case when i % 10 = 1 then 100 else -10 end, 'H87', case when i % 10 = 1 then 'purchase' else 'sale' end,
          'erp_stock_movement', '${item}-m' || i / 500, '${item}-ml' || i, i % 500 + 1, 'MANY' || i / 500, '${person}', day, day
        from generate_series(1, ${rows}) i, lateral (select current_date - 1000 + (i * 990 / ${rows})::int as day) d;
      insert into erp_value_ledger (id, organization_id, created_by, updated_by, value_date, ledger_date, item, stock_ledger, quantity, unit, amount, kind, expected, source_object, source_record, source_line, source_line_number, source_document_number, posted_at)
        select 'v-' || id, organization_id, created_by, updated_by, ledger_date, ledger_date, item, id, quantity, unit, quantity * (3 + source_line_number / 10 % 5), 'price', false, source_object, source_record, source_line, source_line_number, source_document_number, posted_at
        from erp_stock_ledger where item = '${item}' and quantity > 0;
      analyze`);
    await timedRun(room, `${rows} rows:`, async () => (await query(`select id from erp_item_cost where item = '${item}' and valued_through is not null`)).length === 1, 200_000);
    const [{ value, quantity, sum }] = await query<{ value: string; quantity: string; sum: string }>(`select c.value, c.quantity, (select sum(amount) from erp_value_ledger v where v.item = c.item) as sum from erp_item_cost c where item = '${item}'`);
    expect([Number(value), Number(quantity)]).toEqual([Number(sum), rows]);
  }, 300_000);
});
