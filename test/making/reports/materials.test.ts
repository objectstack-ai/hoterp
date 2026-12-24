import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { day, UNITS } from '../../fixtures/stock-company';
import { BILL_OF_DESK, FULL } from '../work-orders/jobs';
import { openFloor, refused, type Floor } from './floor';

const BILL_OF_TOP = { item: 'TOP', makes: 1, lines: [{ item: 'BOARD', quantity: 2, how_taken: 'when_reported' as const }] };

/** Rule 116. The numbers are those of docs/stages/04/examples.md. */
describe('A report takes its materials by itself', () => {
  let shop: Floor;
  beforeAll(async () => {
    shop = await openFloor();
  });
  afterAll(() => shop?.close());
  beforeEach(async () => {
    await shop.empty();
    await shop.activeBill(BILL_OF_DESK);
  });
  afterEach(async () => {
    await shop.addsUp();
    await shop.workAddsUp();
  });

  it('EX-04-13 two more', async () => {
    await shop.holds(FULL);
    const { id } = await shop.released('DESK', 10);
    await shop.did(id, 10, 6);
    expect(await shop.of(id, 'taken_quantity')).toMatchObject({ LEG: 24, SCREW: 101 });
    await shop.reopen(id);
    expect(await shop.report(id, 10, 1)).toMatchObject(refused('WORK_ORDER_NOT_RELEASED'));
    await shop.edit('erp_work_order', id, { quantity: 12 });
    await shop.release(id);
    expect(await shop.of(id, 'required_quantity')).toMatchObject({ LEG: 48, SCREW: 202 });
    await shop.did(id, 10, 6);
    expect(await shop.of(id, 'taken_quantity')).toMatchObject({ LEG: 48, SCREW: 202 });
    expect(await shop.order(id)).toMatchObject({ revision: 2 });
  });

  it('EX-04-24 broken legs are issued by hand and change nothing for the report', async () => {
    await shop.holds(FULL);
    const { id } = await shop.released('DESK', 10);
    await shop.issues(id, 'LEG', 2);
    await shop.did(id, 10, 10);
    expect(await shop.material(id, 'LEG')).toMatchObject({ taken_quantity: 40, issued_quantity: 2, used_quantity: 42, still_needed_quantity: 0 });
    expect(await shop.onHand()).toMatchObject({ 'LEG MAIN': 958 });
  });

  it('EX-04-25 not enough legs', async () => {
    await shop.holds({ TOP: 10, LEG: 20, SCREW: 1000 });
    const { id } = await shop.released('DESK', 10);
    const before = [await shop.onHand(), await shop.operations(id), await shop.materials(id)];
    expect(await shop.report(id, 10, 6)).toMatchObject(refused('MATERIALS_MISSING', expect.stringMatching(/LEG[^]*20[^]*5/)));
    expect([await shop.onHand(), await shop.operations(id), await shop.materials(id)]).toEqual(before);
    expect(await shop.rows('erp_production_report')).toEqual([]);
    await shop.did(id, 10, 5);
    expect(await shop.onHand()).toEqual({ 'TOP MAIN': 5, 'SCREW MAIN': 916 });
  });

  it('EX-04-26 dated before the legs came', async () => {
    await shop.receive('MAIN', [{ item: 'TOP', quantity: 10 }, { item: 'SCREW', quantity: 200 }], { date: day(-3) });
    await shop.receive('MAIN', [{ item: 'LEG', quantity: 40 }], { date: day(-1) });
    const { id } = await shop.released('DESK', 10);
    expect(await shop.dated(day(-2), id, 10, 10)).toMatchObject(refused('MATERIALS_MISSING', expect.stringContaining('LEG')));
    expect(await shop.dated(day(-1), id, 10, 10)).toMatchObject({ ok: true });
    expect((await shop.ledger()).slice(-3).map(({ ledger_date }) => String(ledger_date).slice(0, 10))).toEqual([day(-1), day(-1), day(-1)]);
  });

  it('EX-04-35 oil comes last', async () => {
    await shop.activeBill({ ...BILL_OF_DESK, lines: [...BILL_OF_DESK.lines, { item: 'OIL', quantity: 0.1, how_taken: 'when_reported', operation: 20 }] }, 2);
    await shop.holds({ ...FULL, OIL: 5 });
    const { id } = await shop.released('DESK', 10);
    await shop.did(id, 10, 10);
    expect((await shop.onHand())['OIL MAIN']).toBe(5);
    await shop.did(id, 20, 4, 1);
    expect((await shop.onHand())['OIL MAIN']).toBe(4.5);
  });

  it('EX-04-70 report anyway, and the next one takes the rest', async () => {
    await shop.holds({ TOP: 10, LEG: 20, SCREW: 1000 });
    const { id } = await shop.released('DESK', 10);
    await shop.did(id, 10, 6, 0, { report_anyway: true });
    expect(await shop.onHand()).toEqual({ 'TOP MAIN': 4, 'SCREW MAIN': 899 });
    expect(await shop.material(id, 'LEG')).toMatchObject({ taken_quantity: 20, owed_quantity: 4 });
    await shop.holds({ LEG: 40 });
    await shop.did(id, 10, 4);
    expect(await shop.onHand()).toEqual({ 'LEG MAIN': 20, 'SCREW MAIN': 832 });
    expect(await shop.of(id, 'owed_quantity')).toMatchObject({ TOP: 0, LEG: 0, SCREW: 0 });
  });

  it('EX-04-71 owed at the end', async () => {
    await shop.holds({ ...FULL, LEG: 36 });
    const { id } = await shop.released('DESK', 10);
    await shop.issues(id, 'GLUE', 0.5);
    await shop.did(id, 10, 10, 0, { report_anyway: true });
    await shop.did(id, 20, 10);
    expect(await shop.tryFinish(id)).toMatchObject(refused('WORK_ORDER_NOT_FINISHED', expect.stringMatching(/LEG[^]*4|4[^]*LEG/)));
    // Nobody worked, and there is nothing to take either.
    expect(await shop.report(id, 10, 0)).toMatchObject(refused('REPORT_IS_EMPTY'));
    await shop.holds({ LEG: 3 });
    await shop.did(id, 10, 0, 0, { minutes: 15 });
    expect(await shop.material(id, 'LEG')).toMatchObject({ taken_quantity: 39, owed_quantity: 1 });
    expect(await shop.tryFinish(id)).toMatchObject({ ok: false });
    await shop.finish(id, true);
    expect(await shop.material(id, 'LEG')).toMatchObject({ used_quantity: 39, owed_quantity: 0 });
    expect((await shop.onHand())['LEG MAIN']).toBeUndefined();
  });

  it('EX-04-73 a fifth leg', async () => {
    await shop.holds(FULL);
    const { id } = await shop.released('DESK', 10);
    await shop.did(id, 10, 6);
    await shop.reopen(id);
    await shop.edit('erp_work_order_material', (await shop.material(id, 'LEG')).id, { base_quantity: 5 });
    await shop.release(id);
    expect(await shop.material(id, 'LEG')).toMatchObject({ required_quantity: 50, owed_quantity: 6 });
    await shop.did(id, 10, 1);
    expect(await shop.material(id, 'LEG')).toMatchObject({ taken_quantity: 35, owed_quantity: 0 });
  });

  it("EX-04-91 a customer's legs stay reserved", async () => {
    await shop.holds({ ...FULL, LEG: 50 });
    // As Confirm of a sales order would leave it.
    const { id: sales_order } = await shop.seed('erp_sales_order', { customer: shop.idOf('NORTH'), currency: 'USD', status: 'confirmed' });
    await shop.seed('erp_sales_order_line', { sales_order, item: shop.idOf('LEG'), warehouse: shop.idOf('MAIN'), quantity: 45, unit: UNITS.piece, base_unit: UNITS.piece, reserved_quantity: 45 });
    const { id } = await shop.released('DESK', 10);
    expect(await shop.report(id, 10, 2)).toMatchObject(refused('MATERIALS_MISSING', expect.stringMatching(/LEG[^]*1/)));
    await shop.did(id, 10, 1);
    expect((await shop.onHand())['LEG MAIN']).toBe(46);
  });

  it('EX-04-98 three from four boards', async () => {
    await shop.activeBill({ ...BILL_OF_TOP, makes: 3, lines: [{ item: 'BOARD', quantity: 4, how_taken: 'when_reported' }] });
    await shop.holds({ BOARD: 4 });
    const { id } = await shop.released('TOP', 3);
    await shop.did(id, 10, 2);
    expect(await shop.of(id, 'taken_quantity')).toEqual({ BOARD: 3 });
    await shop.did(id, 10, 1);
    expect(await shop.of(id, 'taken_quantity')).toEqual({ BOARD: 4 });
  });

  it('EX-04-100 two lines of one item', async () => {
    await shop.holds({ LEG: 30 });
    const line = { item: 'LEG', how_taken: 'when_reported' };
    const { id } = await shop.released('DESK', 10, { bill: null, lines: [{ ...line, base_quantity: 4 }, { ...line, base_quantity: 1 }] });
    expect(await shop.report(id, 10, 10)).toMatchObject(refused('MATERIALS_MISSING', expect.stringMatching(/50[^]*30[^]*6/)));
    await shop.did(id, 10, 10, 0, { report_anyway: true });
    expect((await shop.materials(id)).map(({ taken_quantity, owed_quantity }) => [Number(taken_quantity), Number(owed_quantity)])).toEqual([[30, 10], [0, 10]]);
  });

  it('EX-04-102 the legs came a day later', async () => {
    await shop.receive('MAIN', [{ item: 'TOP', quantity: 10 }, { item: 'SCREW', quantity: 200 }], { date: day(-3) });
    await shop.receive('MAIN', [{ item: 'LEG', quantity: 40 }], { date: day(-1) });
    const { id } = await shop.released('DESK', 10);
    expect(await shop.dated(day(-2), id, 10, 10, 0, { report_anyway: true })).toMatchObject({ ok: true });
    expect(await shop.of(id, 'taken_quantity')).toMatchObject({ TOP: 10, SCREW: 168, LEG: 0 });
    expect(await shop.of(id, 'owed_quantity')).toMatchObject({ LEG: 40 });
    await shop.did(id, 10, 0, 0, { minutes: 10 });
    expect(await shop.of(id, 'taken_quantity')).toMatchObject({ LEG: 40 });
    expect(await shop.of(id, 'owed_quantity')).toMatchObject({ LEG: 0 });
  });

  it('EX-04-124 by hand from now on', async () => {
    await shop.holds(FULL);
    const { id } = await shop.released('DESK', 10);
    await shop.reopen(id);
    await shop.edit('erp_work_order_material', (await shop.material(id, 'LEG')).id, { how_taken: 'by_hand' });
    await shop.release(id);
    await shop.issues(id, 'LEG', 40);
    await shop.did(id, 10, 10);
    expect(await shop.of(id, 'taken_quantity')).toEqual({ TOP: 10, SCREW: 168, LEG: 0, GLUE: 0 });
    expect((await shop.onHand())['LEG MAIN']).toBe(960);
    expect(await shop.of(id, 'still_needed_quantity')).toMatchObject({ LEG: 0 });
  });
});
