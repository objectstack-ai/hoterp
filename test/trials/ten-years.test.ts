import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { runCosts } from '../costs/costs-office';
import { day } from '../fixtures/stock-company';
import { loadTenYears } from '../fixtures/ten-years';
import type { Answer } from '../kit/app';
import { ledgerDifferences } from '../kit/ledger';

/**
 * A large company after ten years: 10,000,000 rows in each ledger, and a few items in nearly every document. What it found stands in docs/stages/01/ten-years.md. The targets are those of the designs, which name 1,000,000
 * rows: they are held to here all the same, where they are met. Needs 25 GB of disk and about a quarter of an hour. ⛔ Nothing else may run on the machine.
 */
describe('ten years of a large company', () => {
  let room: Awaited<ReturnType<typeof runCosts>>;
  let volume: Awaited<ReturnType<typeof loadTenYears>>;
  beforeAll(async () => {
    room = await runCosts('test/trials/costs/no-costing.config.ts');
    volume = await loadTenYears(room.app);
  }, 1_800_000);
  afterAll(() => room?.close());

  const median = (times: number[]) => [...times].sort((a, b) => a - b)[times.length >> 1];
  /** Three times, printed, and the one in the middle. */
  const timed = async (what: string, ask: () => Promise<Answer>) => {
    const times: number[] = [];
    for (let i = 0; i < 3; i++) {
      const start = performance.now();
      const answer = await ask();
      times.push(Math.round(performance.now() - start));
      expect(answer, answer.message).toMatchObject({ ok: true });
    }
    console.log(`${what}: ${times.join(', ')} ms`);
    return median(times);
  };
  /** The five busiest items first, then those after the ones that are kept in batches. */
  const items = (lines: number) => Array.from({ length: lines }, (_, i) => volume.item(i < 5 ? i + 1 : i + 11));
  const draft = async (head: Record<string, unknown>, which: string[]) => {
    const stock_movement = (await room.create('manager', 'erp_stock_movement', head)).id;
    for (let i = 0; i < which.length; i += 250) {
      const rows = which.slice(i, i + 250).map((item) => ({ stock_movement, item, quantity: 1, unit: 'H87' }));
      expect((await room.call('manager', 'POST', '/data/erp_stock_movement_line/import', { format: 'json', writeMode: 'insert', rows })).data.errors).toBeFalsy();
    }
    return stock_movement as string;
  };

  it('is loaded as posting would have written it', async () => {
    const [{ rows }] = await room.app.database.query<{ rows: string }>('select count(*) as rows from erp_stock_ledger');
    expect(rows).toBe('10000000');
    const keys = ['item', 'warehouse', 'batch'].map((key) => [key, key] as [string, string]);
    expect(await ledgerDifferences(room.app.database, { balance: { object: 'erp_stock_balance', quantity: 'on_hand' }, ledger: { object: 'erp_stock_ledger', quantity: 'quantity' }, keys })).toEqual([]);
  }, 300_000);

  const newest = { top: 50, sort: [{ field: 'posted_at', order: 'desc' }] };
  it.each([
    ['every row', 'erp_stock_ledger', undefined],
    ['the busiest item', 'erp_stock_ledger', { item: 'volume-i1' }],
    ['a quiet item', 'erp_stock_ledger', { item: 'volume-i5000' }],
    ['the busiest warehouse', 'erp_stock_ledger', { warehouse: 'volume-w1' }],
    ['every value row', 'erp_value_ledger', undefined],
    ['the value of the busiest item', 'erp_value_ledger', { item: 'volume-i1' }],
  ])('lists the newest first, %s', async (what, object, where) => {
    expect(await timed(`List of ${what}`, () => room.call('accountsManager', 'POST', `/data/${object}/query`, { ...newest, ...(where && { where }) }))).toBeLessThan(1_000);
  });

  it.each([
    [20, 0, 1_000], [20, 365, 1_000], [500, 0, 5_000], [500, 365, 5_000],
  ])('posts an issue of %i lines dated %i days ago within %i ms', async (lines, ago, target) => {
    const times: number[] = [];
    for (let i = 0; i < 3; i++) {
      const id = await draft({ movement_type: 'issue', reason: 'own_use', from_warehouse: volume.warehouse(1), movement_date: day(-ago) }, items(lines));
      const start = performance.now();
      expect(await room.call('manager', 'POST', `/actions/erp_stock_movement/erp_post_movement/${id}`, { params: {} })).toMatchObject({ ok: true });
      times.push(Math.round(performance.now() - start));
    }
    console.log(`Issue of ${lines} lines, ${ago} days ago: ${times.join(', ')} ms`);
    expect(median(times)).toBeLessThan(target);
  }, 180_000);

  // Each in a warehouse where nothing was counted yet: the first 500 lines have the busiest items.
  it.each([[2, 0], [3, 7], [4, 30]])('counts 500 lines in W%i on a paper of %i days ago', async (warehouse, ago) => {
    const press = async (what: string, by: 'clerk' | 'manager', action: string, id: string, target: number) => {
      const start = performance.now();
      const answer = await room.call(by, 'POST', `/actions/erp_stock_count/${action}/${id}`, { params: {} });
      const took = Math.round(performance.now() - start);
      console.log(`Count of ${ago} days ago, ${what}: ${took} ms`);
      expect(answer, answer.message).toMatchObject({ ok: true });
      expect(took).toBeLessThan(target);
    };
    const { id } = await room.create('clerk', 'erp_stock_count', { warehouse: volume.warehouse(warehouse), ...(ago && { counted_at: new Date(Date.now() - ago * 86_400_000).toISOString() }) });
    await press('load', 'clerk', 'erp_load_stock', id, 5_000);
    const lines = await room.app.database.query<{ id: string; line_number: number; on_hand: string }>(`select l.id, line_number, on_hand from erp_stock_count_line l
      join erp_stock_balance b on b.item = l.item and b.warehouse = '${volume.warehouse(warehouse)}' and b.batch_key = coalesce(l.batch, '-') where stocktake = '${id}'`);
    expect(lines).toHaveLength(500);
    for (let i = 0; i < 500; i += 100) {
      const operations = lines.slice(i, i + 100).map((line) => ({ object: 'erp_stock_count_line', action: 'update', id: line.id, data: { counted_quantity: Number(line.on_hand) + (Number(line.line_number) % 2) } }));
      expect(await room.call('clerk', 'POST', '/batch', { operations, atomic: true })).toMatchObject({ ok: true });
    }
    await press('Work Out Differences', 'manager', 'erp_work_out_differences', id, 8_000);
    await press('Post', 'manager', 'erp_post_count', id, 8_000);
  }, 120_000);

  // Both add up a whole ledger, and no index helps. They are printed, and not held to a target.
  it.each([
    ['Stock on a Past Date', 'erp_stock_ledger', ['item', 'item_code', 'warehouse', 'unit'], 'quantity', 'ledger_date'],
    ['Stock Value on a Day', 'erp_value_ledger', ['item', 'item_code'], 'value', 'value_date'],
  ])('adds up %s', async (what, datasetName, dimensions, measure, dimension) => {
    const selection = { dimensions, measures: [measure], order: { item_code: 'asc' }, hideZeroRowsBy: dimensions, timeDimensions: [{ dimension, dateRange: ['1900-01-01', day(-30)] }] };
    await timed(`${what}, a month ago`, () => room.call('accountsManager', 'POST', '/analytics/dataset/query', { datasetName, selection }));
  }, 120_000);

  it('works out the costs of what is new', async () => {
    const { query } = room.app.database;
    const runs = (after: string) => query<{ took: string; error: string | null; started: string }>(`select extract(epoch from completed_at - started_at) as took, error, started_at::text as started
      from sys_job_run where job_name = 'erp_work_out_costs' and status <> 'running' and started_at > '${after}' order by started_at`);
    const now = async () => (await query<{ now: string }>('select now()::text as now'))[0].now;
    const nextRun = async (what: string) => {
      const after = await now();
      const [run] = await vi.waitFor(async () => { const all = await runs(after); expect(all.length).toBeGreaterThan(0); return all; }, { timeout: 280_000, interval: 300 });
      console.log(`The costing job, ${what}: ${Number(run.took).toFixed(1)} s`);
      expect(run.error).toBeNull();
      return Number(run.took);
    };
    await room.app.startAnother('test/costs/objectstack.config.ts');
    // First what was posted above. What is less than two minutes old when an item is valued is valued once more.
    const start = await now();
    await vi.waitFor(async () => expect(Number((await runs(start)).at(-1)?.took ?? Infinity)).toBeLessThan(4), { timeout: 1_200_000, interval: 2_000 });
    const idle = await nextRun('nothing new');
    const id = await draft({ movement_type: 'receipt', reason: 'found', to_warehouse: volume.warehouse(1), movement_date: day(-365) }, [volume.item(5)]);
    expect(await room.call('manager', 'POST', `/actions/erp_stock_movement/erp_post_movement/${id}`, { params: {} })).toMatchObject({ ok: true });
    const late = await nextRun('one of the busiest items from a year ago on');
    expect(idle).toBeLessThan(10);
    expect(late).toBeLessThan(60);
  }, 1_800_000);
});
