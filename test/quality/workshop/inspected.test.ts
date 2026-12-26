import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { day } from '../../fixtures/stock-company';
import { refused } from '../../making/reports/floor';
import { FULL } from '../../making/work-orders/jobs';
import { confirming } from '../../orders/confirming/acts';
import { orderroom } from '../../orders/orderroom';
import { openShop, type Shop } from './shop';

const done = { ok: true };
const DESK = {
  item: 'DESK', makes: 1,
  lines: [{ item: 'TOP', quantity: 1, how_taken: 'when_reported' as const }, { item: 'LEG', quantity: 4, how_taken: 'when_reported' as const }],
  operations: [{ operation_number: 10, name: 'Assemble', reported: true }, { operation_number: 20, name: 'Pack', reported: true }],
};
const PAINT = { item: 'PAINT', makes: 100, lines: [{ item: 'OIL', quantity: 60, how_taken: 'when_reported' as const }] };
const some = (rejected: number) => ({ rejected, reason: 'work' });

/** Rules 202, 207, 210 and 211 of docs/stages/06-quality/design.md, with 117, 118 and 126 of stage 4. The numbers are those of docs/stages/06-quality/examples.md. */
describe('What a report makes is inspected', () => {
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
    for (const item of ['DESK', 'PAINT', 'TOP']) await shop.inspectsMade(item, null);
    await shop.activeBill(DESK);
    await shop.activeBill(PAINT);
  });
  afterEach(async () => {
    await shop.batchesOf('PAINT');
    await shop.addsUp();
    await shop.workAddsUp();
    await shop.inspections.waitsAddUp();
  });
  const finish = (id: string, rejected = 0) => shop.inspections.finish(id, rejected ? some(rejected) : {});
  /** An order for so many DESK, whose Assemble is inspected. */
  const assembleInspected = async (quantity = 10, others = {}) => {
    const order = await shop.draft('DESK', quantity, others);
    expect(await shop.inspects(order.id, 10)).toMatchObject(done);
    await shop.release(order.id);
    return order;
  };
  /** The only inspection of an operation. */
  const lookedAt = async (order: string, number: number) => {
    const found = await shop.lookedAt(order, number);
    expect(found).toHaveLength(1);
    return found[0];
  };
  const oilCame = (ago: number) => shop.receive('MAIN', [{ item: 'OIL', quantity: 100 }], { reason: 'opening_stock', date: day(-ago) });
  const made = async () => (await shop.ledger()).filter(({ reason }) => reason === 'made');

  it('EX-06-145 between two operations', async () => {
    await shop.holds({ TOP: 1000, LEG: 1000 });
    const { id } = await assembleInspected();
    const report = await shop.did(id, 10, 10);
    const inspection = await lookedAt(id, 10);
    expect(report).toMatchObject({ outcome: 'to_inspect', inspection: inspection.inspection_number });
    expect(inspection).toMatchObject({
      kind: 'made', status: 'open', quantity: 10, item: 'DESK', warehouse: null, batch: null, plan: shop.idOf('LOOK'), work_order: id, source_object: 'erp_production_report', source_record: report.id,
      source_line_number: 0, source_document_number: report.report_number,
    });
    const now = async () => {
      const { made_quantity, open_quantity } = await shop.order(id);
      return [...(await shop.pieces(id, 10)), (await shop.progress(id, 20))[3], (await shop.onHand())['DESK MAIN'] ?? 0, Number(made_quantity), Number(open_quantity)];
    };
    expect(await now()).toEqual([10, 10, 0, 0, 0, 0, 10]);
    expect(await shop.report(id, 20, 1)).toMatchObject(refused('MORE_THAN_GIVEN', '1 at 20 Pack are too many, because 0 are ready there. Of the pieces of 10 Assemble, 10 wait to be inspected and 0 are held.'));
    const answer = await finish(inspection.id, 2);
    const hold = await shop.inspections.holdOf(inspection.id);
    expect(answer).toMatchObject({ ok: true, data: { outcome: 'held', hold: hold.hold_number } });
    expect(hold).toMatchObject({ kind: 'pieces', status: 'open', warehouse: null, work_order: id, operation: inspection.operation, source_record: report.id, responsible: shop.people.Ana });
    expect(await shop.inspections.one(inspection.id)).toMatchObject({ status: 'done', ledger_row: null });
    // The example counts the two that are held among those that wait.
    expect(await now()).toEqual([10, 0, 2, 8, 0, 0, 10]);
    expect(await shop.report(id, 20, 9)).toMatchObject(refused('MORE_THAN_GIVEN'));
    expect(await shop.did(id, 20, 8)).not.toHaveProperty('outcome');
    expect(await now()).toEqual([10, 0, 2, 0, 8, 8, 2]);
    expect(await shop.of(id, 'taken_quantity')).toEqual({ TOP: 10, LEG: 40 });
    expect((await shop.progress(id, 10))[4]).toBe(0);
  });

  it('EX-06-151 a batch of paint', async () => {
    await oilCame(1);
    await shop.inspectsMade('PAINT');
    const { id, number } = await shop.released('PAINT', 100);
    expect(await shop.dated(day(-1), id, 10, 100)).toMatchObject({ ok: true, data: { outcome: 'to_inspect' } });
    expect(await shop.onHand()).toEqual({ 'OIL MAIN': 40 });
    expect(await shop.batchesOf('PAINT')).toEqual({ [number]: [day(-1), day(89)] });
    const inspection = await lookedAt(id, 10);
    expect(shop.codeOf(inspection.batch)).toBe(number);
    expect(await shop.inspections.finish(inspection.id, { rejected: 4.5, reason: 'work' })).toMatchObject(done);
    expect(await shop.onHand()).toEqual({ 'OIL MAIN': 40, [`PAINT ${number} MAIN`]: 95.5 });
    const [row, ...others] = await made();
    expect(others).toEqual([]);
    const [report] = await shop.rows('erp_production_report');
    expect(row).toMatchObject({ ledger_date: expect.stringContaining(day()), source_record: report.id, source_line: report.id, source_line_number: 0, source_document_number: report.report_number });
    expect(await shop.inspections.one(inspection.id)).toMatchObject({ ledger_row: row.id });
    expect(await shop.pieces(id, 10)).toEqual([100, 0, 4.5]);
    expect(await shop.batchesOf('PAINT')).toEqual({ [number]: [day(-1), day(89)] });
  });

  it('EX-06-152 not while the order is changed', async () => {
    await shop.holds(FULL);
    const { id, number } = await assembleInspected();
    await shop.did(id, 10, 10);
    const inspection = await lookedAt(id, 10);
    await shop.reopen(id);
    const reopened = refused('WORK_ORDER_NOT_RELEASED', expect.stringContaining(number));
    expect(await finish(inspection.id)).toMatchObject(reopened);
    expect(await shop.inspections.accept([inspection.id])).toMatchObject(reopened);
    expect(await shop.inspections.one(inspection.id)).toMatchObject({ status: 'open' });
    // What posts nothing stays possible.
    expect(await shop.inspections.split(inspection.id, 4)).toMatchObject(done);
    expect(await shop.inspections.start(inspection.id)).toMatchObject(done);
    await shop.release(id);
    expect(await finish(inspection.id)).toMatchObject(done);
    expect(await shop.pieces(id, 10)).toEqual([10, 4, 0]);
  });

  it('EX-06-172 two reports, one batch', async () => {
    await oilCame(10);
    await shop.inspectsMade('PAINT');
    const { id, number } = await shop.released('PAINT', 150);
    expect(await shop.dated(day(-10), id, 10, 100)).toMatchObject(done);
    expect(await shop.dated(day(-2), id, 10, 50)).toMatchObject(done);
    const [hundred, fifty] = await shop.lookedAt(id, 10);
    expect([hundred.quantity, fifty.quantity]).toEqual([100, 50]);
    expect(await finish(fifty.id)).toMatchObject(done);
    expect(await shop.batchesOf('PAINT')).toEqual({ [number]: [day(-10), day(80)] });
    expect((await shop.onHand())[`PAINT ${number} MAIN`]).toBe(50);
    expect(await finish(hundred.id)).toMatchObject(done);
    expect((await shop.onHand())[`PAINT ${number} MAIN`]).toBe(150);
    expect(await shop.batchesOf('PAINT')).toEqual({ [number]: [day(-10), day(80)] });
  });

  it('EX-06-174 a closed day in the workshop', async () => {
    await shop.holds({ TOP: 1000, LEG: 1000 });
    await shop.inspectsMade('DESK');
    const { id } = await shop.draft('DESK', 10);
    expect(await shop.inspects(id, 10)).toMatchObject(done);
    await shop.release(id);
    await shop.did(id, 10, 10);
    const between = await lookedAt(id, 10);
    expect(await finish((await shop.inspections.split(between.id, 1)).data.id)).toMatchObject(done);
    await shop.did(id, 20, 1);
    await shop.closeThrough(day());
    const last = await lookedAt(id, 20);
    expect(await finish(last.id)).toMatchObject(refused('PERIOD_CLOSED'));
    expect([await shop.pieces(id, 20), (await shop.inspections.one(last.id)).status]).toEqual([[1, 1, 0], 'open']);
    // Nothing comes into stock between two operations, or when all is rejected.
    expect(await finish(between.id)).toMatchObject(done);
    expect(await finish(last.id, 1)).toMatchObject(done);
    expect([await shop.pieces(id, 10), await shop.pieces(id, 20)]).toEqual([[10, 0, 0], [1, 0, 1]]);
  });

  it('EX-06-176 made for a customer: what passes is reserved when it comes in, not when it is reported', async () => {
    await shop.inspectsMade('DESK');
    const { lines: [line] } = await sales.confirmed('sales', { with: 'NORTH', lines: [{ item: 'DESK', quantity: 10 }] });
    await shop.holds({ TOP: 1000, LEG: 1000 });
    const { id } = await shop.released('DESK', 10, { sales_order_line: line });
    await shop.did(id, 10, 10);
    await shop.did(id, 20, 10);
    const reserved = async () => Number((await shop.row('erp_sales_order_line', line)).reserved_quantity);
    expect(await reserved()).toBe(0);
    expect(await finish((await lookedAt(id, 20)).id, 1)).toMatchObject(done);
    expect(await reserved()).toBe(9);
    const [{ id: hold }] = await shop.rows('erp_hold');
    expect(await shop.held.decide(hold, 'use', 1, { note: 'For the showroom' })).toMatchObject(done);
    expect(await reserved()).toBe(10);
  });

  it('rule 126: what is made for a material of another order is reserved for that, but nothing of a batch that is blocked', async () => {
    await shop.inspectsMade('TOP');
    await shop.inspectsMade('PAINT');
    const { id: above } = await shop.released('DESK', 3, { bill: null, lines: [{ item: 'TOP', base_quantity: 1 }, { item: 'PAINT', base_quantity: 2 }] });
    const madeFor = async (item: 'TOP' | 'PAINT', quantity: number) => {
      const { id } = await shop.released(item, quantity, { bill: null, work_order_material: (await shop.material(above, item)).id });
      await shop.did(id, 10, quantity);
      return lookedAt(id, 10);
    };
    expect(await finish((await madeFor('TOP', 4)).id)).toMatchObject(done);
    const paint = await madeFor('PAINT', 5);
    expect(await shop.press('erp_batch', 'erp_block_batch', paint.batch, 'qualityManager', { why: 'It does not dry' })).toMatchObject(done);
    expect(await finish(paint.id)).toMatchObject(done);
    expect(await shop.of(above, 'reserved_quantity')).toEqual({ TOP: 3, PAINT: 0 });
  });

  it('rule 202: the plan of the operation counts, for the last one without a plan that of the product, and only for good pieces', async () => {
    await shop.holds({ TOP: 1000, LEG: 1000 });
    shop.know('POLISH', (await shop.plan({ name: 'POLISH', checks: [] })).id);
    await shop.inspectsMade('DESK', 'POLISH');
    const { id } = await shop.released('DESK', 10);
    // An operation that is not the last one is not inspected by the plan of the product.
    expect(await shop.did(id, 10, 10)).not.toHaveProperty('outcome');
    expect(await shop.did(id, 20, 0, 1)).not.toHaveProperty('outcome');
    await shop.did(id, 20, 2, 1);
    // As the plans are when the report is posted. The one that is there keeps its plan.
    await shop.inspectsMade('DESK', null);
    expect(await shop.did(id, 20, 1)).not.toHaveProperty('outcome');
    await shop.reopen(id);
    expect(await shop.inspects(id, 20)).toMatchObject(done);
    await shop.release(id);
    await shop.inspectsMade('DESK', 'POLISH');
    await shop.did(id, 20, 3);
    expect((await shop.lookedAt(id, 20)).map(({ plan, quantity }) => [shop.codeOf(plan), quantity])).toEqual([['POLISH', 2], ['LOOK', 3]]);
    expect(await shop.pieces(id, 20)).toEqual([6, 5, 0]);
    expect(await shop.onHand()).toMatchObject({ 'DESK MAIN': 1 });
  });

  it('rule 211: they come into the warehouse that the order has when they pass', async () => {
    await shop.inspectsMade('DESK');
    const { id } = await shop.released('DESK', 10, { bill: null });
    await shop.did(id, 10, 10);
    const inspection = await lookedAt(id, 10);
    await shop.reopen(id);
    expect(await shop.edit('erp_work_order', id, { product_warehouse: shop.idOf('SHOP') })).toMatchObject(done);
    await shop.release(id);
    expect(await finish(inspection.id)).toMatchObject(done);
    expect(await shop.onHand()).toEqual({ 'DESK SHOP': 10 });
    // One that is done says so first, whatever has become of its order.
    await shop.reopen(id);
    expect(await finish(inspection.id)).toMatchObject(refused('INSPECTION_CLOSED'));
  });

  it('rule 211: nothing comes into a warehouse that is not used any more, and what is rejected needs none', async () => {
    // HotERP keeps one active that a released order names, but reads the orders just before it writes. So the database is changed here as somebody in between would.
    const [driver] = shop.stack.kernel.getService<any>('objectql').drivers.values();
    const used = (active: boolean) => driver.update('erp_warehouse', shop.idOf('SHOP'), { active });
    await shop.inspectsMade('DESK');
    const { id } = await shop.released('DESK', 10, { bill: null, product_warehouse: shop.idOf('SHOP') });
    await shop.did(id, 10, 10);
    const { id: good } = await lookedAt(id, 10);
    const { id: bad } = (await shop.inspections.split(good, 1)).data;
    await used(false);
    expect(await finish(good)).toMatchObject(refused('WAREHOUSE_INACTIVE'));
    expect([await shop.pieces(id, 10), await shop.onHand(), (await shop.inspections.one(good)).status]).toEqual([[10, 10, 0], {}, 'open']);
    expect(await finish(bad, 1)).toMatchObject(done);
    await used(true);
    expect(await finish(good)).toMatchObject(done);
    expect(await shop.onHand()).toEqual({ 'DESK SHOP': 9 });
  });

  it('rules 207, 208: the pieces of one report are split, looked at by their checks, and each inspection keeps its own row of the ledger', async () => {
    await shop.inspectsMade('DESK', 'PLAN_PANEL');
    const { id } = await shop.released('DESK', 10, { bill: null });
    await shop.did(id, 10, 10);
    const { id: first } = await lookedAt(id, 10);
    const { id: second } = (await shop.inspections.split(first, 4)).data;
    expect(await finish(first)).toMatchObject(refused('INSPECTION_INCOMPLETE'));
    // In the same millisecond, so that the time does not tell the two rows apart.
    vi.useFakeTimers({ toFake: ['Date'], now: Date.now() });
    try {
      await shop.inspections.finished(first, 2);
      await shop.inspections.finished(second);
    } finally {
      vi.useRealTimers();
    }
    expect(await finish(second)).toMatchObject(refused('INSPECTION_CLOSED'));
    expect(await finish(first, 7)).toMatchObject(refused('INSPECTION_CLOSED'));
    const rows = await made();
    expect(rows.map(({ quantity }) => quantity)).toEqual([4, 4]);
    const own = [(await shop.inspections.one(first)).ledger_row, (await shop.inspections.one(second)).ledger_row];
    expect(own.sort()).toEqual(rows.map((row) => row.id).sort());
    expect(await shop.pieces(id, 10)).toEqual([10, 0, 2]);
    expect(await shop.order(id)).toMatchObject({ made_quantity: 8, open_quantity: 2 });
  });

  it('rule 207: more than there is, or half a desk, is not rejected', async () => {
    const { id } = await shop.draft('DESK', 10, { bill: null, steps: [{ operation_number: 10, name: 'Pack', reported: true }] });
    expect(await shop.inspects(id, 10)).toMatchObject(done);
    await shop.release(id);
    await shop.did(id, 10, 10);
    const inspection = await lookedAt(id, 10);
    for (const rejected of [11, 0.5, -1]) expect(await shop.inspections.finish(inspection.id, some(rejected))).toMatchObject(refused('QUANTITY_NOT_POSSIBLE'));
    expect(await shop.inspections.finish(inspection.id, { rejected: 1 })).toMatchObject(refused('INSPECTION_INCOMPLETE'));
    expect(await shop.pieces(id, 10)).toEqual([10, 10, 0]);
    expect([await shop.onHand(), await made()]).toEqual([{}, []]);
  });

  it('rule 207: Accept passes the pieces of several reports on, and leaves alone what an order that is changed keeps waiting', async () => {
    await shop.holds({ TOP: 1000, LEG: 1000 });
    const [one, other] = [await assembleInspected(), await assembleInspected()];
    for (const good of [1, 2]) await shop.did(one.id, 10, good);
    await shop.did(other.id, 10, 4);
    await shop.reopen(other.id);
    const waiting = await shop.inspections.inspections();
    const [left] = await shop.lookedAt(other.id, 10);
    expect(await shop.inspections.accept(waiting.map(({ id }) => id))).toMatchObject({ ok: true, data: { accepted: 2, outcome: 'left_alone', left_alone: left.inspection_number } });
    expect([await shop.pieces(one.id, 10), await shop.pieces(other.id, 10)]).toEqual([[3, 0, 0], [4, 4, 0]]);
    expect((await shop.progress(one.id, 20))[3]).toBe(3);
  });

  it('rule 118: posting says at once that pieces wait and that the batch has another expiry', async () => {
    await shop.inspectsMade('PAINT');
    const { id } = await shop.released('PAINT', 20, { bill: null });
    await shop.create('masterData', 'erp_batch', { item: shop.idOf('PAINT'), batch_number: 'P-1', made_on: day(-91), expires_on: day(-1) });
    const batch = { batch_number: 'P-1' };
    const [first, second] = [await shop.did(id, 10, 10, 0, batch), await shop.did(id, 10, 10, 0, batch)];
    expect(first).toMatchObject({ outcome: 'to_inspect_and_expiry', inspection: expect.stringMatching(/^IN-/), batch: 'P-1', was: day(-1), expires_on: day(90) });
    // The first one is in force and names the batch, so the second does not date it.
    expect(second).toMatchObject({ outcome: 'to_inspect' });
  });

  it('a report whose pieces were inspected waits for the card that reverses it', async () => {
    const { id } = await shop.draft('DESK', 10, { bill: null, steps: DESK.operations });
    expect(await shop.inspects(id, 10)).toMatchObject(done);
    await shop.release(id);
    const { id: report } = await shop.did(id, 10, 10);
    expect(await shop.reverse(report)).toMatchObject(refused('NOT_BUILT_YET'));
    expect(await finish((await lookedAt(id, 10)).id)).toMatchObject(done);
    const { id: next } = await shop.did(id, 20, 1);
    expect(await shop.reverse(report)).toMatchObject(refused('NOT_BUILT_YET'));
    // One without an inspection is reversed as ever.
    expect(await shop.reverse(next)).toMatchObject(done);
  });
});
