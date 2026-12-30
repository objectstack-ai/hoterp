import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { day } from '../fixtures/stock-company';
import { openOrderCosts } from './order-costs-room';

/** Rules 130 to 133 of docs/stages/04/design.md, where a day has more than one thing on it. The answers are those of the examples. */
describe('What an order is expected to cost, and what comes back to it', () => {
  let room: Awaited<ReturnType<typeof openOrderCosts>>;
  const T = day(0);
  beforeAll(async () => { room = await openOrderCosts(); await room.currency('USD'); });
  afterAll(() => room?.close());
  beforeEach(() => room.start());
  afterEach(async () => {
    await room.addsUp();
    await room.workAddsUp();
    const before = await room.everything();
    await room.earlier(10);
    await room.run();
    expect(await room.everything()).toEqual(before); // another run changes nothing
    await room.forget();
    await room.run();
    expect(await room.everything()).toEqual(before); // and neither does one that works everything out at once
    vi.useRealTimers();
  });
  const makes = async (product: string, item: string, quantity: number) => {
    const { id } = await room.released(product, quantity, { lines: [{ item, base_quantity: 1, how_taken: 'by_hand' }], steps: [{ operation_number: 10, name: 'Make', reported: true }] });
    await room.press('erp_work_order', 'erp_free_materials', id, 'production');
    return id as string;
  };
  const post = async (work_order: string, good_quantity: number, report_date: string) => {
    const { id } = await room.create('shopFloor', 'erp_production_report', { work_order, operation: (await room.operation(work_order, 10)).id, good_quantity, report_date });
    await room.good(room.press('erp_production_report', 'erp_post_production_report', id, 'shopFloor'));
    return id as string;
  };
  /** PANEL by batch, three days ago, at 0.33333. */
  const receiveBatches = (batches: Record<string, number>) => room.moved({ type: 'receipt', to: 'MAIN', date: day(-3), lines: Object.entries(batches).map(([batch, quantity]) => ({ item: 'PANEL', batch, quantity, unit_cost: 0.33333 })) });
  const expected = async (work_order: string) => Number((await room.rows('erp_work_order_cost', { work_order }))[0].expected_material);
  const out = (item: string, quantity: number, date: string) => room.moved({ type: 'issue', from: 'MAIN', reason: 'own_use', date, lines: [{ item, quantity }] });
  const bought = async (date: string, quantity: number, price: number, item = 'DESK') => {
    const order = await room.confirmed('purchase', { with: 'MILL', lines: [{ item, quantity, price }] });
    return room.received({ with: 'MILL', date, lines: [{ for: order.lines[0], quantity }] });
  };

  it('EX-04-166: nothing moved on the day of the Release', async () => {
    await room.receive(day(-1), 'LEG', 3, 0.33333);
    await out('LEG', 1, day(-1));
    const a = await makes('DESK', 'LEG', 300);
    await room.run();
    expect(await expected(a)).toBe(100.5);
  });
  it('EX-04-167: finished with nothing made, then reopened the next day', async () => {
    await room.receive(day(-3), 'BOARD', 1, 40);
    const a = await makes('TOP', 'BOARD', 1);
    await room.issued(a, [{ item: 'BOARD', quantity: 1 }], { date: day(-2) });
    await room.good(room.press('erp_work_order', 'erp_finish_work_order', a, 'production', { finish_anyway: true }));
    await room.run();
    const finished = [[T, 'nothing_made', 40]];
    expect([await room.lostOn(a), await room.costOf(a)]).toMatchObject([finished, { total: 40, in_progress: null }]);
    vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + 86_400_000 });
    await room.good(room.press('erp_work_order', 'erp_reopen_work_order', a, 'production'));
    await room.run();
    expect([await room.lostOn(a), await room.costOf(a)]).toMatchObject([[...finished, [day(0), 'nothing_made', -40]], { total: 40, in_progress: 40 }]);
  });
  it.each([['first', 5, 100], ['second', 2, 100]])('EX-04-170, the %s case: what comes back was of a report without a value', async (_, back, answer) => {
    await room.receive(day(-3), 'DESK', 4, 10);
    const a = await makes('DESK', 'DESK', 10);
    const b = await makes('TOP', 'DESK', 10);
    await post(a, 10, day(-2));
    await out('DESK', 3, day(-2));
    await room.issued(b, [{ item: 'DESK', quantity: 5 }], { date: day(-2) });
    await room.returned(b, [{ item: 'DESK', quantity: back }], { date: day(-1) });
    await room.run();
    expect(await expected(a)).toBe(answer);
  });
  it('EX-04-170, the third case: what came back on the day it left was not taken', async () => {
    await room.receive(day(-3), 'DESK', 4, 10);
    const a = await makes('DESK', 'DESK', 10);
    const b = await makes('TOP', 'DESK', 10);
    await post(a, 10, day(-2));
    await room.issued(b, [{ item: 'DESK', quantity: 4 }], { date: day(-2) });
    await room.returned(b, [{ item: 'DESK', quantity: 4 }], { date: day(-2) });
    await out('DESK', 3, day(-2));
    await room.receive(day(-1), 'DESK', 1, 24);
    await room.run();
    expect(await expected(a)).toBe(170);
  });
  it('EX-04-171: a material of which something goes back that day', async () => {
    await room.receive(day(-5), 'LEG', 10, 10);
    const receipt = await bought(day(-5), 10, 10, 'LEG');
    await room.receive(day(-4), 'LEG', 10, 40);
    await room.cameBack('purchase', receipt, { ...room.some(receipt, 10), date: T });
    const a = await makes('DESK', 'LEG', 10);
    await room.run();
    expect(await expected(a)).toBe(250);
  });
  it('EX-04-172: more comes back than had left, on the day it left', async () => {
    await room.receive(day(-3), 'LEG', 9, 0.33333);
    const a = await makes('DESK', 'LEG', 10);
    await room.issued(a, [{ item: 'LEG', quantity: 1 }], { date: day(-2) });
    await room.issued(a, [{ item: 'LEG', quantity: 3 }], { date: day(-2) });
    const one = await room.returned(a, [{ item: 'LEG', quantity: 1 }], { date: day(-2) });
    await room.reverse(one, 'manager', { issue_date: day(-1) });
    const four = await room.returned(a, [{ item: 'LEG', quantity: 4 }], { date: day(-2) });
    await room.run();
    expect([await room.worth(four, day(-2)), await room.worth(four, day(-1)), await room.worth(four, T)]).toEqual([1.34, 1.33, 1.33]);
  });
  // The day of a circle has figures of its own. The order is in one only for the other batch: of L1 more came back on that day than had left.
  it('EX-04-172 of two batches, for an order that takes the item round that day', async () => {
    for (const batch of ['L1', 'L2']) await room.batch('PANEL', batch);
    await receiveBatches({ L1: 8, L2: 1 });
    const a = await makes('PANEL', 'PANEL', 10);
    await room.run();
    await room.issued(a, [{ item: 'PANEL', quantity: 1, batch: 'L1' }], { date: day(-2) });
    await room.issued(a, [{ item: 'PANEL', quantity: 3, batch: 'L1' }], { date: day(-2) });
    await room.issued(a, [{ item: 'PANEL', quantity: 1, batch: 'L2' }], { date: day(-2) });
    await post(a, 1, day(-2));
    for (const { id, batch_number } of await room.rows('erp_batch', { item: room.idOf('PANEL') })) room.know(batch_number, id);
    // It is expected to cost 0.33, so a PANEL is worth 3.00 ÷ 9 the whole day
    const one = await room.returned(a, [{ item: 'PANEL', quantity: 1, batch: 'L1' }], { date: day(-2) });
    await room.reverse(one, 'manager', { issue_date: day(-1) });
    const four = await room.returned(a, [{ item: 'PANEL', quantity: 4, batch: 'L1' }], { date: day(-2) });
    await room.run();
    // Through the day 0.67 for 2 of the 3, and 0.67 for the first one with the one beyond. Later 1.00 for the 3, and 0.33.
    expect([await room.worth(four, day(-2)), await room.worth(four, day(-1)), await room.worth(four, T)]).toEqual([1.34, 1.33, 1.33]);
  });
  it('EX-04-173: what goes back beside a report without a value', async () => {
    await room.receive(day(-3), 'DESK', 10, 10);
    const receipt = await bought(day(-2), 10, 40);
    const a = await makes('DESK', 'DESK', 10);
    await post(a, 10, T);
    await out('DESK', 15, T);
    await room.cameBack('purchase', receipt, { ...room.some(receipt, 10), date: T });
    await room.run();
    expect(await expected(a)).toBe(100);
  });
  it('EX-04-173, the third case: the report is reversed the next day', async () => {
    await room.receive(day(-3), 'DESK', 4, 10);
    const a = await makes('DESK', 'DESK', 10);
    const report = await post(a, 10, day(-2));
    await room.good(room.press('erp_production_report', 'erp_reverse_production_report', report, 'production', { report_date: day(-1) }));
    await out('DESK', 3, day(-1));
    await room.receive(T, 'DESK', 1, 24);
    await room.run();
    expect(await expected(a)).toBe(170);
  });
});
