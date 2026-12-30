import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { runCosts } from '../../costs/costs-office';
import { loadVolume } from '../../fixtures/volume';
import { loadMovements } from './movements';

/**
 * A run of the costing job in a company that has kept costs for long: 1,000,000 ledger rows, and since the last run a receipt was entered late for each of 500 items, so that ten value rows of each change.
 * Written past the app, like the volume.
 */
/** Those of five hundreds: the movements of the volume have a hundred items each. */
const [FIRST, LAST] = [100, 599];
const ITEMS = 500;
const CHANGED = 10;
describe('a run of the costing job after a day', () => {
  let room: Awaited<ReturnType<typeof runCosts>>;
  const query = <Row,>(sql: string) => room.app.database.query<Row>(sql);
  const runs = () => query<{ status: string; error: string | null; took: string }>(`select status, error, extract(epoch from completed_at - started_at) as took from sys_job_run where job_name = 'erp_work_out_costs' order by started_at`);
  const rowsOfAverage = async () => Number((await query<{ n: string }>(`select count(*) as n from erp_value_ledger where kind = 'average'`))[0].n);
  beforeAll(async () => {
    room = await runCosts();
    await loadVolume(room.app);
    await loadMovements(room.app);
    // The other items were valued long ago.
    await query(`
      insert into erp_item_cost (id, organization_id, created_by, updated_by, item, unit, quantity, value, cost_missing, orders_counted, returns_counted, valued_through)
        select 'volume-c' || id, organization_id, created_by, updated_by, id, base_unit, 500, 1000, false, true, true, now() - interval '1 hour' from erp_item where id like 'volume-i%' and substr(id, 9)::int not between ${FIRST} and ${LAST}
        on conflict (organization_id, item) do nothing`); // the job may have begun
  }, 900_000);
  afterAll(() => room?.close());

  it('values 500 items with 5,000 changed rows', async () => {
    await room.app.startAnother('test/costs/objectstack.config.ts');
    const valued = (since: string) => vi.waitFor(async () => {
      expect((await query<{ n: string }>(`select count(*) as n from erp_item_cost where valued_through > ${since} and substr(item, 9)::int between ${FIRST} and ${LAST}`))[0].n).toBe(String(ITEMS));
      expect((await runs()).at(-1)!.status).toBe('success');
    }, { timeout: 280_000, interval: 200 });
    await valued(`'2000-01-01'`);
    const before = await rowsOfAverage();
    expect(before).toBe(ITEMS * 50);
    const first = await runs();
    // As if that had been yesterday: what was posted in the last two minutes before an item was valued counts as new.
    await query(`update erp_value_ledger set posted_at = posted_at - interval '1 day'; update erp_item_cost set valued_through = now() - interval '10 minutes'; analyze`);
    const last = first.length;
    const [{ now }] = await query<{ now: string }>('select now()::text as now');
    await query(`
      insert into erp_stock_ledger (id, organization_id, created_by, updated_by, ledger_date, item, warehouse, quantity, unit, reason, source_object, source_record, source_line, source_line_number, source_document_number, posted_by, posted_at, created_at)
        select 'late-' || i, organization_id, created_by, updated_by, ledger_date, item, warehouse, 20, unit, 'purchase', source_object, 'late', 'late-' || i, i, 'LATE', posted_by, now(), now()
        from generate_series(${FIRST}, ${LAST}) i join erp_stock_ledger l on l.id = 'volume-l' || i || '-1-17';
      insert into erp_value_ledger (id, organization_id, created_by, updated_by, value_date, ledger_date, item, stock_ledger, quantity, unit, amount, kind, expected, source_object, source_record, source_line, source_line_number, source_document_number, posted_at)
        select 'late-v' || id, organization_id, created_by, updated_by, ledger_date, ledger_date, item, id, quantity, unit, 200, 'price', false, source_object, source_record, source_line, source_line_number, source_document_number, now()
        from erp_stock_ledger where source_record = 'late'`);
    await valued(`'${now}'`);
    const all = await runs();
    console.log('the first runs:', JSON.stringify(first.map(({ took }) => Number(took))), 'after the day:', JSON.stringify(all.slice(last).map(({ took }) => Number(took))), 'rows', await rowsOfAverage() - before);
    expect(await rowsOfAverage()).toBe(before + ITEMS * CHANGED);
    expect(all.filter(({ error }) => error)).toEqual([]);
    expect.soft(Math.max(...all.slice(last).map(({ took }) => Number(took))), 'seconds').toBeLessThan(60);
  }, 600_000);
});
