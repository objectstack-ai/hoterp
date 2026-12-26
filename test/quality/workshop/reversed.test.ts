import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { day } from '../../fixtures/stock-company';
import { refused } from '../../making/reports/floor';
import { confirming } from '../../orders/confirming/acts';
import { orderroom } from '../../orders/orderroom';
import { openShop, type Shop } from './shop';

const done = { ok: true };
const DESK = {
  item: 'DESK', makes: 1,
  lines: [{ item: 'TOP', quantity: 1, how_taken: 'when_reported' as const }, { item: 'LEG', quantity: 4, how_taken: 'when_reported' as const }],
  operations: [{ operation_number: 10, name: 'Assemble', reported: true }, { operation_number: 20, name: 'Pack', reported: true }],
};
const some = (rejected: number) => (rejected ? { rejected, reason: 'work' } : {});

/** *Reversing the report* in rule 211 of docs/stages/06-quality/design.md, with 120, 40 and 42. The numbers are those of docs/stages/06-quality/examples.md. */
describe('The reversal of a report whose pieces are inspected', () => {
  let shop: Shop;
  let sales: ReturnType<typeof confirming>;
  beforeAll(async () => {
    shop = await openShop();
    const room = shop as unknown as Parameters<typeof orderroom>[0];
    sales = confirming({ ...room, ...orderroom(room) } as Parameters<typeof confirming>[0]);
  });
  afterAll(() => shop?.close());
  beforeEach(async () => {
    await shop.empty();
    for (const item of ['DESK', 'PAINT']) await shop.inspectsMade(item, null);
    await shop.activeBill(DESK);
    await shop.holds({ TOP: 1000, LEG: 1000 });
  });
  afterEach(async () => {
    await shop.batchesOf('PAINT');
    await shop.addsUp();
    await shop.workAddsUp();
    await shop.inspections.waitsAddUp();
  });

  /** Finishes the only open inspection of an operation. Answers its id and that of the hold. */
  const finish = async (order: string, number: number, rejected = 0) => {
    const [{ id }, ...others] = (await shop.lookedAt(order, number)).filter(({ status }) => status === 'open');
    expect(others).toEqual([]);
    const { data, ...answer } = await shop.inspections.finish(id, some(rejected));
    expect(answer).toMatchObject(done);
    return { inspection: id as string, hold: data.hold_id as string };
  };
  /** EX-06-145: Assemble is inspected, 10 of an order for 10 are assembled, 2 are rejected and 8 packed. */
  const twoRejected = async () => {
    const { id, number } = await shop.draft('DESK', 10);
    expect(await shop.inspects(id, 10)).toMatchObject(done);
    await shop.release(id);
    const assembled = await shop.did(id, 10, 10);
    const { inspection, hold } = await finish(id, 10, 2);
    return { id, number, assembled, inspection, hold, packed: await shop.did(id, 20, 8) };
  };
  /** EX-06-148 up to the Finish of the inspection: the product is inspected, and so many of the 10 that are packed are rejected. */
  const packedInspected = async (rejected: number, others = {}) => {
    await shop.inspectsMade('DESK');
    const { id, number } = await shop.released('DESK', 10, others);
    await shop.did(id, 10, 10);
    const report = await shop.did(id, 20, 10);
    return { id, number, report, ...(await finish(id, 20, rejected)) };
  };
  /** Good, scrapped, to inspect and held of an operation, and what is left to do there. */
  const at = async (order: string, number: number) => {
    const step = await shop.operation(order, number);
    return ['good_quantity', 'scrapped_quantity', 'to_inspect_quantity', 'held_quantity', 'left_to_do_quantity'].map((field) => Number(step[field] ?? 0));
  };
  const desks = async () => (await shop.onHand())['DESK MAIN'] ?? 0;
  const made = async (order: string) => Number((await shop.order(order)).made_quantity);
  const rowsOf = async (report: string) => (await shop.ledger()).filter(({ source_record, item }) => source_record === report && item === 'DESK').map(({ quantity }) => Number(quantity));
  const statusOf = async (hold: string) => (await shop.rows('erp_hold', { id: hold })).map(({ status, left_quantity }) => [status, Number(left_quantity)])[0];

  it('EX-06-149 a report taken back', async () => {
    const first = await packedInspected(1);
    const reversed = await shop.reverse(first.report.id);
    expect(reversed).toMatchObject(done);
    expect([await desks(), await made(first.id), await at(first.id, 20), await statusOf(first.hold)]).toEqual([0, 0, [0, 0, 0, 0, 10], ['cancelled', 0]]);
    expect(await rowsOf(reversed.data.id)).toEqual([-9]);
    // One that is done stays so, and says that what it was about is gone.
    expect(await shop.inspections.one(first.inspection)).toMatchObject({ status: 'done', source_reversed: true });

    const second = await packedInspected(1);
    expect(await shop.held.decide(second.hold, 'use', 1, { note: 'A scratch at the back' })).toMatchObject(done);
    const both = await shop.reverse(second.report.id);
    expect(both).toMatchObject(done);
    expect(await rowsOf(both.data.id)).toEqual([-9, -1]);
    expect([await desks(), await made(second.id), await at(second.id, 20)]).toEqual([0, 0, [0, 0, 0, 0, 10]]);

    const third = await packedInspected(1);
    await shop.issue('MAIN', [{ item: 'DESK', quantity: 1 }]);
    expect(await shop.reverse(third.report.id)).toMatchObject({ ok: false, code: 'NOT_ENOUGH_STOCK' });
    expect([await desks(), await made(third.id), await at(third.id, 20), await statusOf(third.hold)]).toEqual([8, 9, [10, 0, 0, 1, 0], ['open', 1]]);
  });

  it('EX-06-150 packed already', async () => {
    const { id, assembled, hold, packed } = await twoRejected();
    expect(await shop.reverse(assembled.id)).toMatchObject(
      refused('MORE_THAN_GIVEN', `${assembled.report_number} cannot be reversed, because 20 Pack has already processed what 10 Assemble passed on. Reverse its reports first.`),
    );
    expect([await at(id, 10), await statusOf(hold)]).toEqual([[10, 0, 0, 2, 0], ['open', 2]]);
    expect(await shop.reverse(packed.id)).toMatchObject(done);
    expect(await shop.reverse(assembled.id)).toMatchObject(done);
    expect([await at(id, 10), await statusOf(hold), await shop.onHand()]).toEqual([[0, 0, 0, 0, 10], ['cancelled', 0], { 'TOP MAIN': 1000, 'LEG MAIN': 1000 }]);
  });

  it('EX-06-170 the first report taken back after two were made again', async () => {
    const { id, assembled, hold, packed } = await twoRejected();
    expect(await shop.held.decide(hold, 'scrap', 2)).toMatchObject(done);
    await shop.did(id, 10, 2);
    await finish(id, 10);
    const { id: last } = await shop.did(id, 20, 2);
    for (const report of [packed.id, last]) expect(await shop.reverse(report)).toMatchObject(done);
    expect(await at(id, 10)).toEqual([10, 2, 0, 0, 0]);
    expect(await shop.reverse(assembled.id)).toMatchObject(done);
    expect([await at(id, 10), await shop.of(id, 'taken_quantity'), await desks()]).toEqual([[2, 0, 0, 0, 8], { TOP: 2, LEG: 8 }, 0]);
    expect((await shop.lookedAt(id, 10)).map(({ status, source_reversed }) => [status, source_reversed])).toEqual([['done', true], ['done', false]]);
    expect(await statusOf(hold)).toEqual(['cancelled', 0]);
  });

  it('rule 211: ends every inspection and every hold, however many came one after the other, and nothing is done with them any more', async () => {
    const { id, assembled, hold, packed } = await twoRejected();
    expect(await shop.reverse(packed.id)).toMatchObject(done);
    // Of the two, one is scrapped and one is inspected again, rejected, and inspected a third time.
    expect(await shop.held.decide(hold, 'scrap', 1)).toMatchObject(done);
    const [scrap] = await shop.held.decisionsOn(hold);
    expect(await shop.held.decide(hold, 'again', 1)).toMatchObject(done);
    const { hold: second } = await finish(id, 10, 1);
    expect(await shop.held.decide(second, 'again', 1)).toMatchObject(done);
    // Two more, one of them scrapped at once: that report is not touched.
    await shop.did(id, 10, 1, 1);
    expect(await at(id, 10)).toEqual([10, 2, 2, 0, 0]);
    expect(await shop.reverse(assembled.id)).toMatchObject(done);
    expect(await at(id, 10)).toEqual([1, 1, 1, 0, 9]);
    expect((await shop.lookedAt(id, 10)).map(({ status, source_reversed }) => [status, source_reversed])).toEqual([['done', true], ['done', true], ['cancelled', true], ['open', false]]);
    expect([await statusOf(hold), await statusOf(second)]).toEqual([['cancelled', 0], ['cancelled', 0]]);

    const third = (await shop.lookedAt(id, 10))[2];
    for (const answer of [await shop.inspections.finish(third.id), await shop.inspections.start(third.id), await shop.inspections.split(third.id, 1)]) expect(answer).toMatchObject(refused('INSPECTION_CLOSED'));
    expect(await shop.held.decide(second, 'good', 1)).toMatchObject(refused('HOLD_CLOSED'));
    expect(await shop.held.takeBack(scrap.id)).toMatchObject(refused('HOLD_CLOSED'));
    expect(await shop.reverse(assembled.id)).toMatchObject(refused('ALREADY_REVERSED'));
  });

  it('while its pieces wait, a report is reversed, and one that somebody has begun to look at too', async () => {
    const { id } = await shop.draft('DESK', 10);
    expect(await shop.inspects(id, 10)).toMatchObject(done);
    await shop.release(id);
    const { id: report } = await shop.did(id, 10, 6);
    const [{ id: first }] = await shop.lookedAt(id, 10);
    expect(await shop.inspections.split(first, 2)).toMatchObject(done);
    expect(await shop.inspections.start(first)).toMatchObject(done);
    expect(await shop.reverse(report)).toMatchObject(done);
    expect([await at(id, 10), (await shop.lookedAt(id, 10)).map(({ status }) => status)]).toEqual([[0, 0, 0, 0, 10], ['cancelled', 'cancelled']]);
  });

  it('rule 211: not dated before the last of its pieces came into stock', async () => {
    await shop.inspectsMade('DESK');
    const { id } = await shop.released('DESK', 10, { bill: null });
    const { data: report } = await shop.dated(day(-3), id, 10, 10);
    const [{ id: inspection }] = await shop.lookedAt(id, 10);
    const early = refused('REVERSED_TOO_EARLY', `Pieces of ${report.report_number} came into stock on ${day()}. Its reversal cannot be dated earlier.`);
    expect(await shop.reverse(report.id, day(-4))).toMatchObject(refused('REVERSED_TOO_EARLY', expect.stringContaining(`is dated ${day(-3)}`)));
    expect(await shop.inspections.finish(inspection)).toMatchObject(done);
    expect(await shop.reverse(report.id, day(-1))).toMatchObject(early);
    expect(await shop.reverse(report.id, day())).toMatchObject(done);
    // One whose pieces still wait can be dated as its report.
    const { data: next } = await shop.dated(day(-3), id, 10, 10);
    expect(await shop.reverse(next.id, day(-3))).toMatchObject(done);
  });

  it('rules 42, 126: what each pass had reserved is given back, and nothing goes that is reserved for somebody else', async () => {
    const { lines: [line] } = await sales.confirmed('sales', { with: 'NORTH', lines: [{ item: 'DESK', quantity: 10 }] });
    const reserved = async (id = line) => Number((await shop.row('erp_sales_order_line', id)).reserved_quantity);
    const { report, hold } = await packedInspected(4, { sales_order_line: line });
    expect(await shop.held.decide(hold, 'good', 4)).toMatchObject(done);
    expect(await reserved()).toBe(10);
    expect(await shop.reverse(report.id)).toMatchObject(done);
    expect([await reserved(), await desks()]).toEqual([0, 0]);

    const free = await packedInspected(0);
    const { lines: [other] } = await sales.confirmed('sales', { with: 'NORTH', lines: [{ item: 'DESK', quantity: 3 }] });
    expect(await reserved(other)).toBe(3);
    expect(await shop.reverse(free.report.id)).toMatchObject({ ok: false, message: expect.stringContaining('reserved') });
    expect([await reserved(other), await desks()]).toEqual([3, 10]);
  });

  it('rule 40: pieces in stock that wait or are held again do not go back', async () => {
    const { report } = await packedInspected(0);
    expect(await shop.held.hold('DESK', 1)).toMatchObject(done);
    const answer = await shop.reverse(report.id);
    expect(answer).toMatchObject({ ok: false, code: 'NOT_ENOUGH_STOCK' });
    expect(answer.message).toContain('held');
    const [{ id: hold }] = await shop.rows('erp_hold', { item: shop.idOf('DESK'), kind: 'goods' });
    expect(await shop.held.decide(hold, 'good')).toMatchObject(done);
    expect(await shop.reverse(report.id)).toMatchObject(done);
  });

  it('rule 211: takes back every pass of its pieces, also when there were more than 500', async () => {
    await shop.inspectsMade('DESK');
    const { id } = await shop.released('DESK', 510, { bill: null });
    const { id: report } = await shop.did(id, 10, 510);
    await finish(id, 10);
    // As if each piece had passed by itself: a ledger with 510 rows of one instead of one of 510.
    const [{ id: row, ...values }] = await shop.rows('erp_stock_ledger', { source_record: report });
    const [engine, system] = [shop.stack.kernel.getService<any>('objectql'), { context: { isSystem: true } }];
    await engine.update('erp_stock_ledger', { id: row, quantity: 1 }, system);
    await engine.insert('erp_stock_ledger', Array.from({ length: 509 }, () => ({ ...values, quantity: 1 })), system);
    expect(await desks()).toBe(510);
    expect(await shop.reverse(report)).toMatchObject(done);
    expect([await desks(), await at(id, 10)]).toEqual([0, [0, 0, 0, 0, 510]]);
  });

  it('takes pieces out of each warehouse that they came into, with their batch', async () => {
    await shop.inspectsMade('PAINT');
    const { id, number } = await shop.released('PAINT', 10, { bill: null });
    const { id: report } = await shop.did(id, 10, 10);
    const { hold } = await finish(id, 10, 4);
    await shop.reopen(id);
    expect(await shop.edit('erp_work_order', id, { product_warehouse: shop.idOf('SHOP') })).toMatchObject(done);
    await shop.release(id);
    expect(await shop.held.decide(hold, 'good', 3)).toMatchObject(done);
    await shop.batchesOf('PAINT');
    const others = { 'TOP MAIN': 1000, 'LEG MAIN': 1000 };
    expect(await shop.onHand()).toEqual({ ...others, [`PAINT ${number} MAIN`]: 6, [`PAINT ${number} SHOP`]: 3 });
    expect(await shop.reverse(report)).toMatchObject(done);
    expect(await shop.onHand()).toEqual(others);
    expect(await at(id, 10)).toEqual([0, 0, 0, 0, 10]);
  });
});
