import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { runCompany } from '../fixtures/stock-company';
import { loadVolume } from '../fixtures/volume';
import { startApp, type RunningApp, type User } from '../kit/app';

// How long Post takes on the loaded ledger, and what each step of it takes. The numbers are printed; what is checked are the targets.
describe('posting at 1,000,000 ledger rows', () => {
  let app: RunningApp;
  let clerk: User;
  let volume: Awaited<ReturnType<typeof loadVolume>>;
  let next = 1;

  beforeAll(async () => {
    process.env.TRIAL_GUARDS = '1';
    app = await startApp('test/trials/objectstack.config.ts');
    clerk = (await runCompany(app)).users.clerk;
    volume = await loadVolume(app);
  });
  afterAll(() => app?.stop());

  /** An issue of so many lines, every line another item. */
  const draft = async (lines: number) => {
    const stock_movement = (
      await clerk.create('erp_stock_movement', { movement_type: 'issue', reason: 'sale', from_warehouse: volume.warehouse('W1') })
    ).id;
    const rows = Array.from({ length: lines }, (_, i) => ({
      stock_movement,
      line_number: i + 1,
      item: volume.item(`V${next++}`),
      quantity: 1,
      unit: 'H87',
    }));
    const start = performance.now();
    for (let i = 0; i < lines; i += 250) {
      const body = { format: 'json', writeMode: 'insert', rows: rows.slice(i, i + 250) };
      const answer = await clerk.call('POST', '/data/erp_stock_movement_line/import', body);
      expect(answer.data.errors).toBeFalsy();
    }
    console.log(`${lines} lines imported in ${Math.round(performance.now() - start)} ms`);
    return stock_movement;
  };

  it.each([
    { lines: 20, target: 1_000 },
    { lines: 500, target: 5_000 },
  ])('$lines lines within $target ms', async ({ lines, target }) => {
    const times: number[] = [];
    for (let round = 0; round < 3; round++) {
      const movement = await draft(lines);
      const start = performance.now();
      const answer = await clerk.action('erp_stock_movement', 'erp_post_movement', {}, movement);
      times.push(Math.round(performance.now() - start));
      expect(answer.ok).toBe(true);
      console.log(`${lines} lines posted in ${times[round]} ms`, JSON.stringify(answer.data));
    }
    expect(times.sort((a, b) => a - b)[1]).toBeLessThan(target);
  });
});
