import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { runCompany } from '../fixtures/stock-company';
import { loadVolume } from '../fixtures/volume';
import { startApp, type Answer, type RunningApp, type User } from '../kit/app';

// How long posting takes on the loaded ledger, and loading a count. The numbers are printed; what is checked are the targets.
describe('posting at 1,000,000 ledger rows', () => {
  let app: RunningApp;
  let clerk: User;
  let manager: User;
  let volume: Awaited<ReturnType<typeof loadVolume>>;
  let heads: Record<string, Record<string, unknown>>;
  let next = 1;

  beforeAll(async () => {
    app = await startApp('objectstack.config.ts');
    const { users, warehouses } = await runCompany(app);
    ({ clerk, manager } = users);
    volume = await loadVolume(app);
    const { warehouse } = volume;
    heads = {
      issue: { movement_type: 'issue', reason: 'sale', from_warehouse: warehouse('W1') },
      receipt: { movement_type: 'receipt', reason: 'purchase', to_warehouse: warehouse('W1') },
      // Nothing of the volume has ever been here, so every line needs a balance row first.
      'first receipt': { movement_type: 'receipt', reason: 'purchase', to_warehouse: warehouses.SHOP },
      transfer: { movement_type: 'transfer', from_warehouse: warehouse('W2'), to_warehouse: warehouse('W3') },
    };
  });
  afterAll(() => app?.stop());

  /** A draft of so many lines, every line another item. */
  const draft = async (kind: string, lines: number) => {
    const stock_movement = (await clerk.create('erp_stock_movement', heads[kind])).id;
    const rows = Array.from({ length: lines }, (_, i) => ({
      stock_movement,
      item: volume.item(`V${next++}`),
      quantity: 1,
      unit: 'H87',
    }));
    for (let i = 0; i < lines; i += 250) {
      const body = { format: 'json', writeMode: 'insert', rows: rows.slice(i, i + 250) };
      const answer = await clerk.call('POST', '/data/erp_stock_movement_line/import', body);
      expect(answer.data.errors).toBeFalsy();
    }
    return stock_movement;
  };

  it.each([
    { kind: 'issue', lines: 20, target: 1_000 },
    { kind: 'receipt', lines: 20, target: 1_000 },
    { kind: 'first receipt', lines: 20, target: 1_000 },
    { kind: 'transfer', lines: 20, target: 1_000 },
    { kind: 'issue', lines: 500, target: 5_000 },
    { kind: 'receipt', lines: 500, target: 5_000 },
    // It creates 500 balance rows as well.
    { kind: 'first receipt', lines: 500, target: 6_000 },
    // It writes 1,000 balances one by one, until the platform takes many in one call: objectstack-ai/objectstack#44290.
    { kind: 'transfer', lines: 500, target: 10_000 },
  ])('$kind of $lines lines within $target ms', async ({ kind, lines, target }) => {
    const times: number[] = [];
    for (let round = 0; round < 3; round++) {
      const movement = await draft(kind, lines);
      const start = performance.now();
      const answer = await clerk.action('erp_stock_movement', 'erp_post_movement', {}, movement);
      times.push(Math.round(performance.now() - start));
      expect(answer.ok).toBe(true);
    }
    console.log(`${kind}, ${lines} lines: ${times.join(', ')} ms`);
    expect(times.sort((a, b) => a - b)[1]).toBeLessThan(target);
  }, 400_000);

  // The warehouse holds 10,000 items, and a count takes the next 500 that are on no other draft count.
  // Posting writes 500 balances and 500 lines one by one: objectstack-ai/objectstack#44290. After Work Out Differences the lines have their
  // numbers, and posting writes the balances only.
  it.each([
    { count: 'every other line with a difference', differs: 1, first: false },
    { count: 'no line with a difference', differs: 0, first: false },
    { count: 'every other line with a difference, after Work Out Differences', differs: 1, first: true },
  ])('a count of 500 lines, $count, is loaded within 5000 ms and posted within 8000 ms', async ({ count: kind, differs, first }) => {
    const times: Record<'load' | 'work out' | 'post', number[]> = { load: [], 'work out': [], post: [] };
    const timed = async (what: keyof typeof times, work: () => Promise<Answer>) => {
      const start = performance.now();
      const answer = await work();
      times[what].push(Math.round(performance.now() - start));
      expect(answer).toMatchObject({ ok: true });
    };
    for (let round = 0; round < 3; round++) {
      const count = (await clerk.create('erp_stock_count', { warehouse: volume.warehouse('W4') })).id;
      await timed('load', () => clerk.action('erp_stock_count', 'erp_load_stock', {}, count));
      const lines = await app.database.query<{ id: string; line_number: string }>(
        `select id, line_number from erp_stock_count_line where stocktake = '${count}'`);
      expect(lines).toHaveLength(500);
      const operations = lines.map(({ id, line_number }) => ({
        object: 'erp_stock_count_line', action: 'update', id, data: { counted_quantity: 100 - differs * (Number(line_number) % 2) },
      }));
      for (let i = 0; i < 500; i += 100)
        expect(await clerk.call('POST', '/batch', { operations: operations.slice(i, i + 100), atomic: true })).toMatchObject({ ok: true });
      if (first) await timed('work out', () => manager.action('erp_stock_count', 'erp_work_out_differences', {}, count));
      await timed('post', () => manager.action('erp_stock_count', 'erp_post_count', {}, count));
    }
    console.log(`count of 500 lines, ${kind}: load ${times.load.join(', ')} ms; ${first ? `work out ${times['work out'].join(', ')} ms; ` : ''}post ${times.post.join(', ')} ms`);
    const median = (all: number[]) => all.sort((a, b) => a - b)[1];
    expect(median(times.load)).toBeLessThan(5_000);
    if (first) expect(median(times['work out'])).toBeLessThan(8_000);
    expect(median(times.post)).toBeLessThan(8_000);
  }, 400_000);

  // A reversal of a transfer writes as many balances as the transfer did. Copy has no target and is only printed.
  it.each([
    { kind: 'receipt', lines: 500, target: 5_000 },
    { kind: 'transfer', lines: 500, target: 10_000 },
  ])('a $kind of $lines lines is reversed within $target ms', async ({ kind, lines, target }) => {
    const times: Record<'Reverse' | 'Copy', number[]> = { Reverse: [], Copy: [] };
    for (let round = 0; round < 3; round++) {
      const movement = await draft(kind, lines);
      const timed = async (button: 'Reverse' | 'Copy') => {
        const start = performance.now();
        const answer = await manager.action('erp_stock_movement', `erp_${button.toLowerCase()}_movement`, {}, movement);
        times[button].push(Math.round(performance.now() - start));
        expect(answer.ok).toBe(true);
      };
      expect((await clerk.action('erp_stock_movement', 'erp_post_movement', {}, movement)).ok).toBe(true);
      await timed('Reverse');
      await timed('Copy');
    }
    console.log(`Reverse and Copy of a ${kind}, ${lines} lines: ${times.Reverse.join(', ')} and ${times.Copy.join(', ')} ms`);
    expect(times.Reverse.sort((a, b) => a - b)[1]).toBeLessThan(target);
  }, 400_000);

  // Every row that stores the code is written by itself: objectstack-ai/objectstack#44290. 1,000 rows are the most an item may have.
  it.each([
    { rows: 100, target: 1_000 },
    { rows: 1_000, target: 10_000 },
  ])('an item on $rows balances gets another code within $target ms', async ({ rows, target }) => {
    const [keeper] = await app.users(1, 'erp_master_data');
    const item = volume.item(`V${next++}`);
    // Nobody has stock of one item in so many batches at once, so the rows are written beneath the app, like the volume.
    const [{ organization_id, warehouse }] = await app.database.query<Record<string, string>>(`select organization_id, warehouse from erp_stock_balance where item = '${item}' limit 1`);
    await app.database.query(`insert into erp_batch (id, organization_id, item, batch_number) select '${item}-b' || n, '${organization_id}', '${item}', 'B' || n from generate_series(1, ${rows - 5}) n`);
    await app.database.query(`insert into erp_stock_balance (id, organization_id, item, item_code, warehouse, batch, batch_key, on_hand, unit)
      select '${item}-s' || n, '${organization_id}', '${item}', 'OLD', '${warehouse}', '${item}-b' || n, '${item}-b' || n, 0, 'H87' from generate_series(1, ${rows - 5}) n`);
    const times: number[] = [];
    for (let round = 0; round < 3; round++) {
      const start = performance.now();
      expect(await keeper.call('PATCH', `/data/erp_item/${item}`, { code: `NEW-${rows}-${round}` })).toMatchObject({ ok: true });
      times.push(Math.round(performance.now() - start));
      expect(await app.database.query(`select item_code, count(*)::int as rows from erp_stock_balance where item = '${item}' group by 1`)).toEqual([{ item_code: `NEW-${rows}-${round}`, rows }]);
    }
    console.log(`another code for an item on ${rows} balances: ${times.join(', ')} ms`);
    expect(times.sort((a, b) => a - b)[1]).toBeLessThan(target);
  }, 400_000);

  // The reversal takes its number inside its transaction, once the balances are written. Whoever saves a new movement after that waits for it.
  it('new movements are saved while a transfer of 500 lines is reversed', async () => {
    const movement = await draft('transfer', 500);
    expect((await clerk.action('erp_stock_movement', 'erp_post_movement', {}, movement)).ok).toBe(true);
    let reversing = true;
    const start = performance.now();
    const reversal = manager.action('erp_stock_movement', 'erp_reverse_movement', {}, movement).finally(() => (reversing = false));
    const waits: number[] = [];
    while (reversing) {
      const asked = performance.now();
      expect((await clerk.call('POST', '/data/erp_stock_movement', heads.receipt)).ok).toBe(true);
      waits.push(Math.round(performance.now() - asked));
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    expect((await reversal).ok).toBe(true);
    console.log(`${waits.length} movements saved during a reversal of ${Math.round(performance.now() - start)} ms, each in ${waits.join(', ')} ms`);
    expect(Math.max(...waits)).toBeLessThan(4_000);
  }, 400_000);
});
