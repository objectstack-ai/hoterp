import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { QualityHome } from '../../src/dashboards/quality-home.dashboard';
import { HoldReasons, SupplierQuality, WorkshopQuality } from '../../src/reports/quality.report';
import type { Role } from '../fixtures/stock-company';
import { openHeldRoom, type HeldRoom } from './held-room';

const DAY = 86_400_000;
const ago = (days: number) => new Date(Date.now() - days * DAY).toISOString();
const thisMonth = new Date().toISOString().slice(0, 7);
const ok = { ok: true };

/** Rule 219 and the Quality Overview of docs/stages/06-quality/design.md, asked for as their pages ask. Over random stories the second calculation says the same: held-stories.test.ts. */
describe('What the reports and the overview of quality count', () => {
  let room: HeldRoom;
  beforeAll(async () => {
    room = await openHeldRoom();
  });
  afterAll(() => room?.close());
  beforeEach(() => room.empty());

  const query = (by: Role, { dataset, rows = [], dimensions = rows, values, runtimeFilter, filter = runtimeFilter }: any) =>
    room.call(by, 'POST', '/analytics/dataset/query', { datasetName: dataset, selection: { dimensions, measures: values, runtimeFilter: filter } });
  const rowsOf = async (shown: any, by: Role = 'qualityManager') => {
    const answer = await query(by, shown);
    expect(answer.ok, answer.message).toBe(true);
    return answer.data.rows as Record<string, any>[];
  };
  /** Supplier Quality: the supplier, the month, inspected, not OK and the share as it stands there. */
  const suppliers = async () =>
    (await rowsOf(SupplierQuality)).map(({ supplier, item, unit, month, inspected, not_ok, not_ok_share }) => {
      expect(item).toBeTruthy();
      expect(unit).toBeTruthy();
      return [supplier, month, Number(inspected), Number(not_ok), new Intl.NumberFormat('en', { style: 'percent', minimumFractionDigits: 1 }).format(not_ok_share)];
    }).sort();
  const reasons = async () => (await rowsOf(HoldReasons)).map(({ reason, kind, month, held, holds }) => [reason, kind, month, Number(held), Number(holds)]).sort();
  const GOODS = 'Goods in Stock';
  const received = async (quantity: number, rejected: number, others = {}) => {
    const receipt = await room.receipt('PANEL', quantity, others);
    return { receipt: receipt.id, ...(await room.finishedOf(receipt.lines[0], rejected)) };
  };

  /** EX-06-122: 100 PANEL with 20 rejected, of which 5 are good after all, 4 used as they are, 3 scrapped, and 6 inspected again with 3 rejected. */
  const decidedOneByOne = async () => {
    const { hold } = await received(100, 20);
    for (const [decision, quantity] of [['good', 5], ['use', 4], ['scrap', 3], ['again', 6]] as const) expect(await room.decide(hold, decision, quantity, { note: 'Agreed' })).toMatchObject(ok);
    const [again] = await room.inspections({ hold });
    const { hold_id: second } = await room.finished(again.id, 3);
    return { hold, second: second as string };
  };

  it('EX-06-123 What the supplier is told', async () => {
    await decidedOneByOne();
    expect(await suppliers()).toEqual([['Board Mill', thisMonth, 100, 15, '15.0%']]);
  });

  it("EX-06-143 A supplier's month", async () => {
    const { hold } = await received(100, 20);
    expect(await room.decide(hold, 'good', 5)).toMatchObject(ok);
    await received(60, 0);
    const { receipt } = await received(40, 5);
    expect(await suppliers()).toEqual([['Board Mill', thisMonth, 200, 20, '10.0%']]);
    expect(await room.press('erp_stock_movement', 'erp_reverse_movement', receipt, 'manager', {})).toMatchObject(ok);
    expect(await suppliers()).toEqual([['Board Mill', thisMonth, 160, 15, '9.4%']]);
  });

  it('EX-06-168 The second inspection does not count', async () => {
    const { second } = await decidedOneByOne();
    expect(await room.decide(second, 'good', 1)).toMatchObject(ok);
    expect(await suppliers()).toEqual([['Board Mill', thisMonth, 100, 15, '15.0%']]);
    expect(await reasons()).toEqual([['Material', GOODS, thisMonth, 15, 1]]);
  });

  it('goods without a supplier are in a row of their own, and what is not finished or came from a customer in none', async () => {
    await received(10, 1, { supplier: null });
    await received(20, 1);
    await room.receipt('PANEL', 30);
    const [desk] = (await room.receive('MAIN', [{ item: 'DESK', quantity: 4 }], { reason: 'returned_by_customer', customer: room.idOf('NORTH') })).lines;
    expect(await room.inspections({ source_line: desk })).toMatchObject([{ kind: 'returned_by_customer' }]);
    await room.finishedOf(desk, 1);
    expect((await suppliers()).sort((a, b) => Number(a[2]) - Number(b[2]))).toEqual([[null, thisMonth, 10, 1, '10.0%'], ['Board Mill', thisMonth, 20, 1, '5.0%']]);
  });

  it('what was put aside by hand has its reason too, but not when that was reversed, and sending goods back changes nothing', async () => {
    const { hold } = await received(100, 20);
    expect(await room.decide(hold, 'back', 2)).toMatchObject(ok);
    expect(await room.hold('PANEL', 7, { reason: 'machine' })).toMatchObject(ok);
    expect(await reasons()).toEqual([['Machine', GOODS, thisMonth, 7, 1], ['Material', GOODS, thisMonth, 20, 1]]);
    const { receipt, hold: cancelled } = await received(40, 5);
    expect(await reasons()).toEqual([['Machine', GOODS, thisMonth, 7, 1], ['Material', GOODS, thisMonth, 25, 2]]);
    expect(await room.press('erp_stock_movement', 'erp_reverse_movement', receipt, 'manager', {})).toMatchObject(ok);
    expect(await room.heldAs(cancelled)).toMatchObject({ status: 'cancelled' });
    expect(await reasons()).toEqual([['Machine', GOODS, thisMonth, 7, 1], ['Material', GOODS, thisMonth, 20, 1]]);
  });

  it('the overview counts what waits for too long, and what was held in the last 30 days', async () => {
    const tile = (id: string) => QualityHome.widgets.find((widget) => widget.id === id)! as any;
    const counted = async (id: string) => Number((await rowsOf(tile(id)))[0]?.[tile(id).values[0]] ?? 0);
    const created = (object: string, id: string, days: number) => room.asSystem(object, { id, created_at: ago(days) });
    const TILES = ['inspections_waiting', 'holds_waiting', 'blocked_batches'];
    const all = async () => Promise.all(TILES.map(counted));

    const held = [(await received(10, 1)).hold, (await received(10, 2)).hold, (await received(10, 4)).hold];
    for (const quantity of [1, 2, 3]) await room.receipt('PANEL', quantity);
    expect(await all()).toEqual([0, 0, 0]);
    const [one, two, young] = await room.inspections({ status: 'open' });
    for (const [{ id }, days] of [[one, 4], [two, 4], [young, 1]] as const) await created('erp_inspection', id, days);
    expect(await room.start(two.id)).toMatchObject(ok);
    for (const [at, days] of [9, 9, 5].entries()) await created('erp_hold', held[at], days);
    expect(await all()).toEqual([2, 2, 0]);
    expect(await room.decide(held[0], 'good')).toMatchObject(ok);
    expect(await all()).toEqual([2, 1, 0]);

    const byReason = async () => (await rowsOf(tile('held_by_reason'))).map((row) => [row.reason, Number(row.held), Number(row.holds)]);
    expect(await byReason()).toEqual([['Material', 6, 3]]);
    await created('erp_hold', held[2], 32);
    expect(await byReason()).toEqual([['Material', 2, 2]]);
  });

  it('the overview counts what was put aside by hand, but not what was reversed nor a second inspection', async () => {
    const byReason = async () => (await rowsOf(QualityHome.widgets.find(({ id }) => id === 'held_by_reason')!)).map((row) => [row.reason, Number(row.held), Number(row.holds)]).sort();
    // 20 less 5 that were good after all. The 3 that were rejected again are among them already.
    await decidedOneByOne();
    expect(await byReason()).toEqual([['Material', 15, 1]]);
    expect(await room.hold('PANEL', 7, { reason: 'machine' })).toMatchObject(ok);
    expect(await byReason()).toEqual([['Machine', 7, 1], ['Material', 15, 1]]);
    const { receipt, hold } = await received(40, 6);
    expect(await byReason()).toEqual([['Machine', 7, 1], ['Material', 21, 2]]);
    expect(await room.press('erp_stock_movement', 'erp_reverse_movement', receipt, 'manager', {})).toMatchObject(ok);
    expect(await room.heldAs(hold)).toMatchObject({ status: 'cancelled' });
    expect(await byReason()).toEqual([['Machine', 7, 1], ['Material', 15, 1]]);
  });

  it('a blocked batch counts while it is in stock', async () => {
    const tile = QualityHome.widgets.find(({ id }) => id === 'blocked_batches')! as any;
    const counted = async () => Number((await rowsOf(tile))[0]?.batches ?? 0);
    await room.batch('GLUE', 'G1');
    await room.receive('MAIN', [{ item: 'GLUE', quantity: 5, batch: 'G1' }], { reason: 'opening_stock' });
    await room.receive('SHOP', [{ item: 'GLUE', quantity: 5, batch: 'G1' }], { reason: 'opening_stock' });
    expect(await room.press('erp_batch', 'erp_block_batch', room.idOf('G1'), 'qualityManager', { why: 'Smells' })).toMatchObject(ok);
    expect(await counted()).toBe(1);
    for (const from of ['MAIN', 'SHOP']) {
      expect(await counted()).toBe(1);
      await room.issue(from, [{ item: 'GLUE', quantity: 5, batch: 'G1' }], { reason: 'scrap' });
    }
    expect(await counted()).toBe(0);
  });

  // Everybody who reads inspections and holds, by the role table of the design. An answer of the platform is the same for a report and for what an agent asks.
  it.each([SupplierQuality, WorkshopQuality, HoldReasons])('$label is for who reads inspections and holds', async (report) => {
    const answers = Object.fromEntries(await Promise.all((['employee', 'masterData', 'technician', 'clerk', 'inspector', 'qualityManager', 'production', 'purchasing', 'sales'] as const).map(
      async (role) => [role, (await query(role, report)).status])));
    expect(answers).toEqual({ employee: 403, masterData: 403, technician: 403, clerk: 200, inspector: 200, qualityManager: 200, production: 200, purchasing: 200, sales: 200 });
  });

  // Last, because the time zone stays.
  it('the month is that of Finish where the company is', async () => {
    const { inspection } = await received(10, 1);
    await room.asSystem('erp_inspection', { id: inspection, finished_at: '2026-10-31T20:00:00Z' });
    expect((await suppliers()).map(([, month]) => month)).toEqual(['2026-10']);
    const answer = await room.stack.raw('/api/settings/localization', {
      method: 'PUT', headers: { 'content-type': 'application/json', authorization: `Bearer ${await room.stack.signIn()}` }, body: JSON.stringify({ timezone: 'Asia/Shanghai' }),
    });
    expect(answer.status, await answer.text()).toBe(200);
    expect((await suppliers()).map(([, month]) => month)).toEqual(['2026-11']);
  });
});
