import { join, resolve } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { runCosts } from '../../costs/costs-office';
import { loadVolume } from '../../fixtures/volume';
import { loadMovements } from './movements';

/**
 * Rule 77 on a database that a version before it has written: a folder with that version, its packages installed, is `BEFORE`. 1,000 items with 100 rows each; of half of them three receipts were entered and reversed ten days later. That
 * version values everything, then this one starts on the same database. In the end every item is worth what it is worth where this version alone has valued it.
 */
const [ITEMS, GONE] = [1_000, 500];
const before = resolve(process.env.BEFORE ?? '.');
/** What vitest has built of this version, and what that one makes of its own. ⛔ A build reads which of them from the environment, so there is one at a time. */
const scripts: Record<string, string> = { '.': process.env.HOTERP_SCRIPTS! };
const from = (folder: string) => { process.env.HOTERP_SCRIPTS = scripts[folder]; };
type Room = Awaited<ReturnType<typeof runCosts>>;

const loaded = async (folder: string) => {
  from(folder);
  const room = await runCosts(join(folder, 'test/trials/costs/no-costing.config.ts'));
  await loadVolume(room.app, ITEMS);
  const columns = `organization_id, created_by, updated_by, item, unit, source_object, posted_by, __search`;
  const row = (name: string, sign: string, reverses: string, day: string) => `
    insert into erp_stock_ledger (id, ledger_date, warehouse, quantity, reason, reverses, source_record, source_line, source_line_number, source_document_number, posted_at, created_at, ${columns})
      select 'volume-l${name}' || i || '-' || n, d, warehouse, ${sign}20, 'purchase', ${reverses}, 'volume-${name}' || i % 10 || '-' || n, 'volume-${name}l' || i || '-' || n, i, 'X${name}' || i % 10 || '-' || n, d, d, ${columns}
        from generate_series(1, ${GONE}) i, generate_series(1, 3) n join lateral (select * from erp_stock_ledger where id = 'volume-l' || i || '-1-' || (4 * n + 1)) l on true, lateral (select l.ledger_date + ${day} as d) day;`;
  await room.app.database.query(`${row('x', '', 'null', '1')} ${row('y', '-', `'volume-lx' || i || '-' || n`, '11')}`);
  await loadMovements(room.app);
  return room;
};
const query = <Row,>(room: Room, sql: string) => room.app.database.query<Row>(sql);
/** Starts the job and waits until it has valued everything. Answers how long its runs took. */
const valued = async (room: Room, folder: string, isDone: string) => {
  const runs = () => query<{ status: string; error: string | null; took: string }>(room, `select status, error, extract(epoch from completed_at - started_at) as took from sys_job_run where job_name = 'erp_work_out_costs' order by started_at`);
  const there = (await runs()).length;
  from(folder);
  const url = await room.app.startAnother(join(folder, 'test/costs/objectstack.config.ts'));
  await vi.waitFor(async () => {
    if ((await runs()).slice(there).some(({ error }) => error)) return; // said below
    expect((await query<{ n: string }>(room, `select count(*) as n from erp_item_cost where valued_through is not null and ${isDone}`))[0].n).toBe(String(ITEMS));
    expect((await runs()).at(-1)!.status).toBe('success');
  }, { timeout: 280_000, interval: 200 });
  await room.app.kill(url);
  const own = (await runs()).slice(there);
  expect(own.filter(({ error }) => error)).toEqual([]);
  return Math.round(own.reduce((sum, { took }) => sum + Number(took), 0) * 10) / 10;
};
const worth = async (room: Room) => Object.fromEntries((await query<{ item: string; value: string; sum: string }>(room, `
  select item, value, (select sum(amount) from erp_value_ledger v where v.item = c.item) as sum from erp_item_cost c`)).map(({ item, value, sum }) => {
  expect(Number(value), item).toBe(Number(sum));
  return [item, Number(value)];
}));

describe.skipIf(!process.env.BEFORE)('what went back, after an update', () => {
  it('is worked out once more, and comes to the same as if this version had valued all of it', async () => {
    await (await import(join(before, 'test/kit/build-scripts.ts'))).default();
    scripts[before] = process.env.HOTERP_SCRIPTS!;
    const rooms: Room[] = [];
    try {
      for (const folder of [before, '.']) rooms.push(await loaded(folder));
      const [old, fresh] = rooms;
      const took = { before: await valued(old, before, 'true'), now: await valued(fresh, '.', 'true'), after_the_update: 0, nothing_new: 0 };
      const [then, right] = [await worth(old), await worth(fresh)];
      // As if that had been yesterday.
      await query(old, `update erp_value_ledger set posted_at = posted_at - interval '1 day'; update erp_stock_ledger set posted_at = posted_at - interval '1 day' where posted_at > now() - interval '1 day'; analyze`);
      took.after_the_update = await valued(old, '.', 'returns_counted');
      const now = await worth(old);
      took.nothing_new = await valued(old, '.', 'returns_counted');
      console.log('seconds:', JSON.stringify(took), 'items with another value:', Object.keys(now).filter((item) => now[item] !== then[item]).length);
      expect(now).toEqual(right);
      expect(now).not.toEqual(then);
    } finally {
      await Promise.all(rooms.map((room) => room.close()));
    }
  }, 900_000);
});
