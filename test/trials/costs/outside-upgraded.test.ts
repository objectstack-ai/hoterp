import { join, resolve } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { runCosts } from '../../costs/costs-office';
import { day } from '../../fixtures/stock-company';
import { jobsIn } from '../../making/work-orders/jobs';
import { workshop } from '../../making/workshop';
import { accountsOffice } from '../../money/accounts-office';
import { ordering } from '../../outside/ordering';
import { receiving } from '../../outside/receiving';
import { shop } from '../../outside/shop';

/**
 * *Upgrading* of part 5C of docs/stages/05/design.md: outside work that a version before it has ordered, received and billed. `BEFORE` is a folder with that version, its packages installed. The same is posted in both
 * versions, the first days of the old one are closed for accounts, and this version starts on that database. In the end everything costs what it costs where this version alone was there.
 */
const before = resolve(process.env.BEFORE ?? '.');
const scripts: Record<string, string> = { '.': process.env.HOTERP_SCRIPTS! };
const from = (folder: string) => { process.env.HOTERP_SCRIPTS = scripts[folder]; };
type Row = Record<string, any>;
const BRIGHT = 'Bright Coating';
const CLOSED = day(-4);

const told = async (folder: string) => {
  from(folder);
  const costs = await runCosts(join(folder, 'test/trials/costs/no-costing.config.ts'));
  const base = { ...costs, ...workshop(costs as never) };
  const floor = { ...base, ...jobsIn(base as never) };
  const work = { ...floor, ...shop(floor as never) };
  const room = { ...work, ...ordering(work as never), ...receiving(work as never), ...accountsOffice(work as never) };
  const { good } = room;
  await room.prepare();
  await good(room.activate((await room.frameBill()).id));
  await room.receive('MAIN', [{ item: 'TUBE', quantity: 900, unit_cost: 2.13 }, { item: 'HANGER', quantity: 900, unit_cost: 0.47 }], { date: day(-9) });
  /** What the supplier charges for this line: by a bill, or settled in another system. */
  const billed = async (order_line: string, quantity: number, price: number, on: number, outside = false) => {
    const bill = await room.draftPurchaseBill({
      supplier: room.idOf(BRIGHT), bill_date: day(on), ...(outside ? { kind: 'settled_outside', note: 'Billed in the old system.' } : { supplier_bill_number: `B-${order_line}-${on}` }), lines: [{ order_line, quantity, price }],
    } as never);
    if (!outside) {
      const [{ total }] = await room.rows('erp_purchase_bill', { id: bill.id }) as [Row];
      expect(await room.call('accountsManager', 'PATCH', `/data/erp_purchase_bill/${bill.id}`, { total_on_paper: Number(total) })).toMatchObject({ ok: true });
      const { code, message, ok } = await room.press('erp_purchase_bill', 'erp_accept_difference', bill.id, 'accountsManager');
      expect(ok || code === 'NO_DIFFERENCE', message).toBe(true);
    }
    await good(room.press('erp_purchase_bill', 'erp_post_purchase_bill', bill.id, 'accountsManager'));
    return bill.id;
  };
  const works: string[] = [];
  for (let n = 0; n < 8; n++) {
    const { id } = await room.usualOrder(20, 20);
    works.push(id);
    const paid = n % 2 === 1;
    // Every third one has no price on its order.
    const { lines: [line] } = await room.confirmedPurchase(BRIGHT, [{ for: [id], quantity: 20, ...(n % 3 === 2 ? { price: null } : { price: 5.31 + n / 4 }), ...(paid ? { scrapped_is_paid: true } : {}) }]);
    const first = await room.receiveWork([{ for: line!, good: 7 + n % 3, scrapped: 1, report_anyway: true }], { date: day(-7 + n % 3) });
    await room.receiveWork([{ for: line!, good: 5, report_anyway: true }], { date: day(-2) });
    if (n % 4 === 1) await good(room.tryReverse(first.id, 'manager', day(-1)));
    if (n !== 6) await billed(line!, 5, 6.17 + n / 8, -5 + n % 4);
    if (n % 4 === 3) await billed(line!, 3, 4.4, -1, true);
    if (n === 4) await good(room.press('erp_purchase_bill', 'erp_reverse_purchase_bill', await billed(line!, 2, 9.99, -3), 'accountsManager', { bill_date: day(-1) }));
    if (n > 1) await good(room.report(id, 30, 5, { report_anyway: true }));
    if (n > 3) await good(room.press('erp_work_order', 'erp_finish_work_order', id, 'production', { finish_anyway: true }));
  }
  return room;
};
type Room = Awaited<ReturnType<typeof told>>;
const query = <T,>(room: Room, sql: string) => room.app.database.query<T>(sql);

/** Starts the job and waits until two runs in a row have written nothing. */
const valued = async (room: Room, folder: string) => {
  const runs = () => query<{ status: string; error: string | null }>(room, `select status, error from sys_job_run where job_name = 'erp_work_out_costs' order by started_at`);
  const rows = async () => (await query<{ n: string }>(room, `select count(*) as n from erp_value_ledger`))[0]!.n;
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
  expect((await runs()).slice(there).filter(({ error }) => error)).toEqual([]);
};
/** What the outside work of each line cost and is billed, in the end. */
const outside = (room: Room) => query<Row>(room, `select o.order_number, c.expected, round(sum(c.amount), 2) as amount, sum(c.quantity) as quantity from erp_outside_cost c join erp_work_order o on o.id = c.work_order group by 1, 2 having sum(c.amount) <> 0 or sum(c.quantity) <> 0 order by 1, 2`);
const costs = (room: Room) => query<Row>(room, `select o.order_number, c.material, c.work, c.outside, c.total, c.made_value, c.in_progress, c.expected_outside, c.outside_missing from erp_work_order_cost c join erp_work_order o on o.id = c.work_order order by 1`);
const worth = (room: Room) => query<Row>(room, `select v.source_document_number as document, v.source_line_number as line, round(sum(v.amount), 2) as amount, sum(v.quantity) as quantity from erp_value_ledger v group by 1, 2, v.stock_ledger order by 1, 2, 3, 4`);
const inClosed = (room: Room) => query<Row>(room, `select stock_ledger, value_date::text as day, kind, sum(amount) as amount from erp_value_ledger where value_date <= '${CLOSED}' group by 1, 2, 3 order by 1, 2, 3`);

describe.skipIf(!process.env.BEFORE)('outside work of a version before its costs, after an update', () => {
  it('costs the same as if this version had been there from the start, and nothing changes in the closed month', async () => {
    await (await import(join(before, 'test/kit/build-scripts.ts'))).default();
    scripts[before] = process.env.HOTERP_SCRIPTS!;
    const rooms: Room[] = [];
    try {
      for (const folder of [before, '.']) rooms.push(await told(folder));
      const [old, fresh] = rooms as [Room, Room];
      await valued(old, before);
      expect(await old.call('manager', 'POST', '/data/erp_stock_closing', { closed_through: CLOSED })).toMatchObject({ ok: true });
      // As in orders-upgraded.test.ts: a version in between closed the accounts.
      from('.');
      await old.app.kill(await old.app.startAnother('test/trials/costs/no-costing.config.ts'));
      await query(old, `insert into erp_accounts_closing (id, organization_id, closed_through, reopens, turn, created_at) select 'closed', organization_id, '${CLOSED}', false, 1, now() from erp_stock_closing limit 1`);
      await query(old, `update erp_value_ledger set posted_at = posted_at - interval '1 day'; update erp_stock_ledger set posted_at = posted_at - interval '1 day'; update erp_item_cost set valued_through = valued_through - interval '1 day'`);
      const then = await inClosed(old);
      await valued(old, '.');
      expect(await inClosed(old)).toEqual(then);
      expect(await query(old, `select id from erp_outside_cost where value_date <= '${CLOSED}'`)).toEqual([]);
      await valued(fresh, '.');
      expect(await outside(fresh)).not.toEqual([]);
      expect(await outside(old)).toEqual(await outside(fresh));
      expect(await costs(old)).toEqual(await costs(fresh));
      expect(await worth(old)).toEqual(await worth(fresh));
    } finally {
      await Promise.all(rooms.map((room) => room.close()));
    }
  }, 900_000);
});
