import { join, resolve } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { runCosts } from '../../costs/costs-office';
import { day } from '../../fixtures/stock-company';
import { issueRoom } from '../../making/issues/issues';
import { jobsIn } from '../../making/work-orders/jobs';
import { workshop } from '../../making/workshop';

/**
 * Rules 130 to 133 of docs/stages/04/design.md on work orders that a version before part 4C has made and valued: a folder with that version, its packages installed, is `BEFORE`. The same is posted in both versions. The old
 * one values it, then its first days are closed for accounts, and this version starts on that database. In the end everything is worth what it is worth where this version alone has valued it.
 */
const before = resolve(process.env.BEFORE ?? '.');
const scripts: Record<string, string> = { '.': process.env.HOTERP_SCRIPTS! };
const from = (folder: string) => { process.env.HOTERP_SCRIPTS = scripts[folder]; };
type Row = Record<string, any>;
const by_hand = (...items: string[]) => ({ lines: items.map((item) => ({ item, base_quantity: 1, how_taken: 'by_hand' })), steps: [{ operation_number: 10, name: 'Make', reported: true, setup_minutes: 1, minutes: 3 }], may_exceed_percent: 100 });
const CLOSED = day(-4);

const told = async (folder: string) => {
  from(folder);
  const costs = await runCosts(join(folder, 'test/trials/costs/no-costing.config.ts'));
  const shop = { ...costs, ...workshop(costs as never) };
  const jobs = jobsIn(shop as never);
  const room = { ...shop, ...jobs, ...issueRoom(jobs) };
  const center = await room.workCenter('BENCH');
  await room.app.database.query(`update erp_work_center set hourly_rate = 37.5 where id = '${center}'`);
  for (const [i, item] of ['BOARD', 'LEG', 'TOP', 'DESK'].entries()) await room.receive('MAIN', [{ item, quantity: 40, unit_cost: [7.31, 2.5, 12.4, 20.19][i] }], { date: day(-9) });
  const good = async (answer: ReturnType<typeof room.press>) => { const { ok, code, message } = await answer; expect(ok, `${code} ${message}`).toBe(true); };
  for (let round = 0; round < 6; round++) {
    const orders: string[] = [];
    const reports: string[] = [];
    const issues: string[] = [];
    for (const [i, [product, item]] of ([['TOP', 'BOARD'], ['DESK', 'TOP'], ['DESK', 'DESK'], ['TOP', 'DESK']] as const).entries()) {
      const { id } = await room.released(product, 8, by_hand(item));
      orders.push(id);
      const [{ id: operation }] = await room.rows('erp_work_order_operation', { work_order: id });
      for (let n = 0; n < 3; n++) {
        const date = day(-8 + ((3 * round + i + n) % 9));
        const issue = await room.draftIssue(id, { date, lines: [{ item, quantity: 1 + n }] });
        await good(room.press('erp_material_issue', 'erp_post_material_issue', issue, 'manager'));
        const report = (await room.create('production', 'erp_production_report', { work_order: id, operation, good_quantity: 1 + (n % 2), minutes: 7 + n, report_date: date })).id;
        await good(room.press('erp_production_report', 'erp_post_production_report', report, 'production'));
        reports.push(report);
        issues.push(issue);
      }
    }
    await good(room.press('erp_production_report', 'erp_reverse_production_report', reports[1 + 3 * (round % 4)], 'production'));
    await good(room.press('erp_material_issue', 'erp_reverse_material_issue', issues[1 + 3 * ((round + 1) % 4)], 'manager'));
    await room.moved({ type: 'issue', from: 'MAIN', reason: 'sale', date: day(-3), lines: [{ item: 'DESK', quantity: 2 }] });
    for (const order of orders.slice(round % 2)) await good(room.press('erp_work_order', 'erp_finish_work_order', order, 'production', { finish_anyway: true }));
  }
  return room;
};
type Room = Awaited<ReturnType<typeof told>>;
const query = <T,>(room: Room, sql: string) => room.app.database.query<T>(sql);

/** Starts the job and waits until two runs in a row have written nothing. Answers how long its runs took. */
const valued = async (room: Room, folder: string) => {
  const runs = () => query<{ status: string; error: string | null; took: string }>(room, `select status, error, extract(epoch from completed_at - started_at) as took from sys_job_run where job_name = 'erp_work_out_costs' order by started_at`);
  const rows = async () => (await query<{ n: string }>(room, `select count(*) as n from erp_value_ledger`))[0].n;
  const there = (await runs()).length;
  from(folder);
  const url = await room.app.startAnother(join(folder, 'test/costs/objectstack.config.ts'));
  let last = '';
  for (let quiet = 0; quiet < 2;) {
    const done = (await runs()).length;
    await vi.waitFor(async () => expect((await runs()).slice(done).some(({ status }) => status !== 'running')).toBe(true), { timeout: 280_000, interval: 200 });
    const now = await rows();
    quiet = now === last ? quiet + 1 : 0;
    last = now;
  }
  await room.app.kill(url);
  const own = (await runs()).slice(there);
  expect(own.filter(({ error }) => error)).toEqual([]);
  return Math.round(own.reduce((sum, { took }) => sum + Number(took), 0) * 10) / 10;
};
/** By document and line, so that the two databases can be compared. */
const worth = (room: Room) => query<Row>(room, `select source_document_number as document, source_line_number as line, round(sum(v.amount), 2) as amount, sum(v.quantity) as quantity from erp_value_ledger v group by 1, 2, v.stock_ledger order by 1, 2, 3`);
const costs = (room: Room) => query<Row>(room, `select o.order_number, c.material, c.work, c.made_value, c.in_progress, c.expected_material, c.expected_work from erp_work_order_cost c join erp_work_order o on o.id = c.work_order order by 1`);
const losses = (room: Room) => query<Row>(room, `select kind, source_document_number as document, quantity, round(sum(amount), 2) as amount from erp_production_loss group by 1, 2, 3 having sum(amount) <> 0 or kind = 'at_no_cost' order by 1, 2, 3, 4`);
const inClosed = (room: Room) => query<Row>(room, `select stock_ledger, value_date::text as day, kind, sum(amount) as amount, sum(quantity) as quantity from erp_value_ledger where value_date <= '${CLOSED}' group by 1, 2, 3 order by 1, 2, 3`);

describe.skipIf(!process.env.BEFORE)('work orders of a version before their costs, after an update', () => {
  it('come to the same as if this version had valued all of it, and nothing changes in the closed month', async () => {
    await (await import(join(before, 'test/kit/build-scripts.ts'))).default();
    scripts[before] = process.env.HOTERP_SCRIPTS!;
    const rooms: Room[] = [];
    try {
      for (const folder of [before, '.']) rooms.push(await told(folder));
      const [old, fresh] = rooms;
      const took = { before: await valued(old, before), after_the_update: 0, nothing_new: 0, now: 0 };
      const kinds = await query<Row>(old, `select kind, count(*) from erp_value_ledger group by 1 order by 1`);
      expect(kinds.map(({ kind }) => kind)).toEqual(['average', 'price']);
      expect(await old.call('manager', 'POST', '/data/erp_stock_closing', { closed_through: CLOSED })).toMatchObject({ ok: true });
      // 0.3.0 cannot close accounts, and this version waits for the costs before it does. A version in between closed them without knowing what a work order costs, so the row is written as that one left it.
      from('.');
      await old.app.kill(await old.app.startAnother('test/trials/costs/no-costing.config.ts'));
      await query(old, `insert into erp_accounts_closing (id, organization_id, closed_through, reopens, turn, created_at) select 'closed', organization_id, '${CLOSED}', false, 1, now() from erp_stock_closing limit 1`);
      await query(old, `update erp_value_ledger set posted_at = posted_at - interval '1 day'; update erp_stock_ledger set posted_at = posted_at - interval '1 day'; update erp_item_cost set valued_through = valued_through - interval '1 day'`);
      const then = await inClosed(old);
      took.after_the_update = await valued(old, '.');
      expect(await inClosed(old)).toEqual(then);
      took.nothing_new = await valued(old, '.');
      took.now = await valued(fresh, '.');
      console.log('seconds:', JSON.stringify(took));
      expect(await costs(old)).toEqual(await costs(fresh));
      expect(await losses(old)).toEqual(await losses(fresh));
      expect(await worth(old)).toEqual(await worth(fresh));
    } finally {
      await Promise.all(rooms.map((room) => room.close()));
    }
  }, 900_000);
});
