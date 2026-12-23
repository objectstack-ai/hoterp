import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { day, runCompany } from '../fixtures/stock-company';
import { startApp, type RunningApp } from '../kit/app';
import { stockroom, type Stockroom } from '../movements/stockroom';

// The app as a customer runs it, except that its hourly check comes every three seconds (test/low/objectstack.config.ts).
describe('The check of reorder levels, by itself', () => {
  let app: RunningApp;
  let room: Stockroom;
  beforeAll(async () => {
    app = await startApp('test/low/objectstack.config.ts');
    const company = await runCompany(app);
    room = stockroom(
      company,
      (as, ...call) => (typeof as === 'string' ? company.users[as] : as).call(...call),
      (object) => app.database.query(`select * from "${object}"`),
    );
  });
  afterAll(() => app?.stop());

  const runs = async () => (await room.rows('sys_job_run')).filter(({ job_name, status }) => job_name === 'erp_check_reorder_levels' && status === 'success').length;
  const twoMoreRuns = async () => {
    const before = await runs();
    await vi.waitFor(async () => expect(await runs()).toBeGreaterThanOrEqual(before + 2), { timeout: 30_000, interval: 500 });
  };

  it('EX-01-28, and one notice however often it runs', async () => {
    await room.batch('GLUE', 'KEEPS');
    await room.batch('GLUE', 'EXPIRED', day(-1));
    await room.receive('MAIN', [{ item: 'GLUE', batch: 'KEEPS', quantity: 15 }, { item: 'GLUE', batch: 'EXPIRED', quantity: 10 }]);
    await room.create('manager', 'erp_reorder_level', { item: room.idOf('GLUE'), warehouse: room.idOf('MAIN'), minimum: 20, target: 60 });
    await twoMoreRuns();

    const [{ is_low, usable_quantity, suggested_quantity }] = await room.rows('erp_reorder_level');
    expect([is_low, Number(usable_quantity), Number(suggested_quantity)]).toEqual([true, 15, 45]);
    expect((await room.rows('sys_inbox_message')).map(({ title }) => title)).toEqual(['Glue runs low in Main Warehouse']);
  });
});
