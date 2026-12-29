import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { day } from '../../fixtures/stock-company';
import { BILL_OF_DESK, FULL } from '../work-orders/jobs';
import { openFloor, refused, type Floor } from './floor';

const BILL_OF_TOP = { item: 'TOP', makes: 1, lines: [{ item: 'BOARD', quantity: 2, how_taken: 'when_reported' as const }] };

/** Rules 114, 115 and 117. The numbers are those of docs/stages/04/examples.md. */
describe('A report counts the pieces, and the last operation brings the product into stock', () => {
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

  it('EX-04-01 the whole way', async () => {
    await shop.holds({ TOP: 12, LEG: 50, SCREW: 200, GLUE: 2 });
    const { id, number } = await shop.released('DESK', 10);
    await shop.issues(id, 'GLUE', 0.5);
    const { report_number } = await shop.did(id, 10, 6);
    expect(await shop.onHand()).toEqual({ 'TOP MAIN': 6, 'LEG MAIN': 26, 'SCREW MAIN': 99, 'GLUE L1 MAIN': 1.5 });
    await shop.did(id, 10, 4);
    expect(await shop.onHand()).toEqual({ 'TOP MAIN': 2, 'LEG MAIN': 10, 'SCREW MAIN': 32, 'GLUE L1 MAIN': 1.5 });
    expect(await shop.order(id)).toMatchObject({ made_quantity: 0, open_quantity: 10, last_posted_on: day() });
    const last = await shop.did(id, 20, 10);
    expect(await shop.onHand()).toEqual({ 'DESK MAIN': 10, 'TOP MAIN': 2, 'LEG MAIN': 10, 'SCREW MAIN': 32, 'GLUE L1 MAIN': 1.5 });
    expect(await shop.order(id)).toMatchObject({ made_quantity: 10, open_quantity: 0 });
    const ledger = (await shop.ledger()).filter(({ reason }) => reason !== 'purchase');
    expect(ledger.map(({ item, quantity, reason, source_document_number }) => [item, quantity, reason, source_document_number]).slice(1)).toEqual([
      ['TOP', -6, 'used_in_making', report_number], ['LEG', -24, 'used_in_making', report_number], ['SCREW', -101, 'used_in_making', report_number],
      ['TOP', -4, 'used_in_making', expect.any(String)], ['LEG', -16, 'used_in_making', expect.any(String)], ['SCREW', -67, 'used_in_making', expect.any(String)],
      ['DESK', 10, 'made', last.report_number],
    ]);
    expect(ledger.at(-1)).toMatchObject({ source_object: 'erp_production_report', source_record: last.id, source_line: last.id });
    expect(ledger[1].source_line).toBe((await shop.material(id, 'TOP')).id);
    await shop.finish(id);
    expect(await shop.report(id, 20, 1)).toMatchObject(refused('WORK_ORDER_NOT_RELEASED', expect.stringContaining(number)));
  });

  it('EX-04-02 finished in parts', async () => {
    await shop.holds(FULL);
    const { id } = await shop.released('DESK', 10);
    await shop.did(id, 10, 10);
    const now = async () => {
      const { made_quantity, open_quantity } = await shop.order(id);
      return [(await shop.onHand())['DESK MAIN'], Number(made_quantity), Number(open_quantity), (await shop.progress(id, 20))[3]];
    };
    await shop.did(id, 20, 3);
    expect(await now()).toEqual([3, 3, 7, 7]);
    await shop.did(id, 20, 5);
    expect(await now()).toEqual([8, 8, 2, 2]);
  });

  it('EX-04-03 one operation is enough', async () => {
    await shop.activeBill(BILL_OF_TOP);
    await shop.holds({ BOARD: 20 });
    const { id } = await shop.released('TOP', 8);
    await shop.did(id, 10, 8);
    expect(await shop.onHand()).toEqual({ 'TOP MAIN': 8, 'BOARD MAIN': 4 });
  });

  it('EX-04-14 fewer than were assembled', async () => {
    await shop.holds(FULL);
    const { id } = await shop.released('DESK', 10);
    await shop.did(id, 10, 6);
    await shop.reopen(id);
    await shop.edit('erp_work_order', id, { quantity: 5 });
    expect(await shop.tryRelease(id)).toMatchObject({ ok: false });
    await shop.edit('erp_work_order', id, { quantity: 6 });
    await shop.release(id);
    expect([(await shop.progress(id, 10))[4], (await shop.progress(id, 20))[4]]).toEqual([0, 6]);
  });

  it('a draft that is changed later is checked again', async () => {
    await shop.activeBill(BILL_OF_TOP);
    const [desk, top] = [await shop.released('DESK', 10), await shop.released('TOP', 8)];
    const draft = await shop.draftReport(desk.id, 10, 5);
    const change = (values: object) => shop.call('shopFloor', 'PATCH', `/data/erp_production_report/${draft}`, values);
    const operation = (await shop.operation(top.id, 10)).id;
    expect(await change({ operation })).toMatchObject({ ok: false, message: expect.stringMatching(/^10 Make is not an operation of WO-/) });
    expect(await shop.reportOf(draft)).toMatchObject({ product: shop.idOf('DESK'), good_quantity: 5 });
    expect(await change({ work_order: top.id, operation, good_quantity: 4 })).toMatchObject({ ok: true });
    expect(await shop.reportOf(draft)).toMatchObject({ product: shop.idOf('TOP'), good_quantity: 4 });
  });

  it('EX-04-28 no more than it was given', async () => {
    await shop.holds(FULL);
    const { id } = await shop.released('DESK', 10);
    await shop.did(id, 10, 5);
    expect(await shop.report(id, 20, 6)).toMatchObject(refused('MORE_THAN_GIVEN', expect.stringMatching(/6[^]*5|5[^]*6/)));
    await shop.did(id, 20, 4, 1);
    expect(await shop.report(id, 20, 1)).toMatchObject(refused('MORE_THAN_GIVEN'));
    expect((await shop.onHand())['DESK MAIN']).toBe(4);
  });

  it('EX-04-29 scrap is made again', async () => {
    await shop.holds(FULL);
    const { id } = await shop.released('DESK', 10);
    await shop.did(id, 10, 10);
    await shop.did(id, 20, 9, 1);
    expect([(await shop.progress(id, 10)).slice(3), (await shop.progress(id, 20)).slice(3)]).toEqual([[1, 1], [0, 1]]);
    expect(await shop.report(id, 10, 2)).toMatchObject(refused('MORE_THAN_WANTED'));
    await shop.did(id, 10, 1);
    await shop.did(id, 20, 1);
    expect((await shop.onHand())['DESK MAIN']).toBe(10);
    expect(await shop.of(id, 'taken_quantity')).toEqual({ TOP: 11, LEG: 44, SCREW: 185, GLUE: 0 });
  });

  it('EX-04-30 scrapped at once', async () => {
    await shop.holds(FULL);
    const { id } = await shop.released('DESK', 10);
    await shop.did(id, 10, 5, 1);
    expect(await shop.of(id, 'taken_quantity')).toMatchObject({ TOP: 6, LEG: 24, SCREW: 101 });
    expect([(await shop.progress(id, 20))[3], (await shop.progress(id, 10))[4]]).toEqual([5, 5]);
    expect(await shop.of(id, 'still_needed_quantity')).toMatchObject({ TOP: 5, LEG: 20, SCREW: 84 });
  });

  it('EX-04-31 a few more', async () => {
    await shop.activeBill({ ...BILL_OF_TOP, may_exceed_percent: 5 });
    await shop.holds({ BOARD: 100 });
    const { id } = await shop.released('TOP', 30);
    expect(await shop.report(id, 10, 32)).toMatchObject(refused('MORE_THAN_WANTED', expect.stringContaining('31')));
    await shop.did(id, 10, 31);
    expect(await shop.onHand()).toEqual({ 'TOP MAIN': 31, 'BOARD MAIN': 38 });
    expect(await shop.order(id)).toMatchObject({ open_quantity: 0 });
  });

  it('EX-04-34 steps nobody reports', async () => {
    await shop.activeBill({ ...BILL_OF_TOP, operations: [{ operation_number: 10, name: 'Read the drawing' }, { operation_number: 20, name: 'Saw' }] });
    await shop.holds({ BOARD: 10 });
    const { id } = await shop.released('TOP', 5);
    expect(await shop.report(id, 10, 5)).toMatchObject(refused('OPERATION_NOT_REPORTED', expect.stringContaining('10 Read the drawing')));
    expect(await shop.start(id, 10)).toMatchObject(refused('OPERATION_NOT_REPORTED'));
    await expect(shop.draftReport(id, 10, 5)).rejects.toThrow(/10 Read the drawing of WO-\d+ is not one that is reported/);
    await shop.did(id, 20, 5);
    expect(await shop.onHand()).toEqual({ 'TOP MAIN': 5 });
  });

  it('EX-04-37 scrap needs a reason, and what is entered must be possible', async () => {
    await shop.holds(FULL);
    const { id } = await shop.released('DESK', 10);
    expect(await shop.report(id, 10, 3, 0, { scrapped_quantity: 1 })).toMatchObject(refused('SCRAP_REASON_MISSING'));
    expect(await shop.report(id, 10, 1.5)).toMatchObject(refused('MADE_QUANTITY_NOT_POSSIBLE'));
    expect(await shop.report(id, 10, -1)).toMatchObject(refused('MADE_QUANTITY_NOT_POSSIBLE'));
    expect(await shop.report(id, 10, 1, 0, { minutes: -1 })).toMatchObject(refused('MINUTES_NOT_POSSIBLE'));
    expect(await shop.report(id, 10, 1, 0, { minutes: 2.5 })).toMatchObject(refused('MINUTES_NOT_POSSIBLE'));
    expect(await shop.report(id, 10, 0)).toMatchObject(refused('REPORT_IS_EMPTY'));
    expect(await shop.rows('erp_production_report')).toEqual([]);
    const { id: report } = await shop.did(id, 10, 3, 1, { scrap_reason: 'machine', done_by: ' Lee ' });
    expect(await shop.reportOf(report)).toMatchObject({ status: 'posted', scrap_reason: 'machine', done_by: 'Lee', minutes: 0, started_key: null, posted_at: expect.anything() });
  });

  it('EX-04-76 three operations', async () => {
    await shop.holds(FULL);
    await shop.activeBill({ ...BILL_OF_DESK, operations: [{ operation_number: 5, name: 'Cut', reported: true }, ...BILL_OF_DESK.operations!] });
    const { id } = await shop.released('DESK', 10);
    await shop.did(id, 5, 10);
    await shop.did(id, 10, 9, 1);
    expect(await Promise.all([5, 10, 20].map(async (number) => (await shop.progress(id, number)).slice(3)))).toEqual([[1, 1], [0, 1], [9, 10]]);
    expect(await shop.report(id, 5, 2)).toMatchObject(refused('MORE_THAN_WANTED'));
    await shop.did(id, 5, 1);
    await shop.did(id, 10, 1);
    await shop.did(id, 20, 10);
    expect((await shop.onHand())['DESK MAIN']).toBe(10);
    expect((await shop.of(id, 'used_quantity')).LEG).toBe(44);
  });

  it('EX-04-85 made inactive meanwhile', async () => {
    await shop.holds(FULL);
    const { id } = await shop.released('DESK', 10);
    await shop.issues(id, 'GLUE', 0.5);
    const active = async (active: boolean) => {
      for (const item of ['DESK', 'GLUE']) expect(await shop.call('masterData', 'PATCH', `/data/erp_item/${shop.idOf(item)}`, { active })).toMatchObject({ ok: true });
    };
    await active(false);
    try {
      await shop.did(id, 10, 10);
      await shop.did(id, 20, 10);
    } finally {
      await active(true);
    }
  });

  it('EX-04-90 a closed month, and a day to come', async () => {
    await shop.closeThrough(day(-5));
    const { id } = await shop.released('DESK', 10);
    expect(await shop.dated(day(-6), id, 10, 0, 0, { minutes: 30 })).toMatchObject(refused('PERIOD_CLOSED'));
    expect(await shop.dated(day(1), id, 10, 0, 0, { minutes: 30 })).toMatchObject(refused('DATE_IN_FUTURE'));
    expect(await shop.progress(id, 10)).toEqual([0, 0, 0, 10, 10]);
  });

  it('EX-04-113 a step added behind', async () => {
    await shop.activeBill({ ...BILL_OF_TOP, operations: [{ operation_number: 10, name: 'Read the drawing' }, { operation_number: 20, name: 'Saw', reported: true }] });
    await shop.holds({ BOARD: 20 });
    for (const sawIsReported of [true, false]) {
      const { id } = await shop.released('TOP', 5);
      await shop.reopen(id);
      await shop.create('production', 'erp_work_order_operation', { work_order: id, operation_number: 30, name: 'Sand' });
      if (!sawIsReported) await shop.edit('erp_work_order_operation', (await shop.operation(id, 20)).id, { reported: false });
      await shop.release(id);
      if (sawIsReported) {
        expect(await shop.report(id, 30, 5)).toMatchObject(refused('MORE_THAN_GIVEN'));
        await shop.did(id, 20, 5);
      }
      await shop.did(id, 30, 5);
    }
    expect(await shop.onHand()).toEqual({ 'TOP MAIN': 10 });
  });

  it('EX-04-15 nothing while it is reopened', async () => {
    await shop.holds(FULL);
    const { id, number } = await shop.released('DESK', 10);
    const first = await shop.did(id, 10, 6);
    const draft = await shop.draftReport(id, 10, 1);
    await shop.reopen(id);
    const stock = await shop.onHand();
    // The issue of glue is refused by the card that posts it.
    for (const answer of [await shop.report(id, 10, 1), await shop.postReport(draft), await shop.start(id, 10), await shop.reverse(first.id)])
      expect(answer).toMatchObject(refused('WORK_ORDER_NOT_RELEASED', expect.stringContaining(number)));
    expect(await shop.onHand()).toEqual(stock);
    await shop.release(id);
    await shop.did(id, 10, 1);
    expect((await shop.progress(id, 10))[0]).toBe(7);
  });

  it('EX-04-16 seven will do, and then it goes on', async () => {
    await shop.holds(FULL);
    const { id, number } = await shop.released('DESK', 10);
    await shop.issues(id, 'GLUE', 0.5);
    await shop.did(id, 10, 7);
    const check = await shop.did(id, 20, 7);
    await shop.finish(id);
    expect(await shop.order(id)).toMatchObject({ status: 'finished', made_quantity: 7, open_quantity: 0 });
    expect((await shop.of(id, 'still_needed_quantity')).LEG).toBe(0);
    for (const answer of [await shop.report(id, 20, 1), await shop.start(id, 10), await shop.reverse(check.id)])
      expect(answer).toMatchObject(refused('WORK_ORDER_NOT_RELEASED', expect.stringContaining(number)));
    await shop.reopen(id);
    await shop.release(id);
    expect(await shop.order(id)).toMatchObject({ status: 'released', open_quantity: 3 });
    expect((await shop.of(id, 'still_needed_quantity')).LEG).toBe(12);
    await shop.did(id, 10, 3);
    await shop.did(id, 20, 3);
    expect(await shop.order(id)).toMatchObject({ made_quantity: 10, open_quantity: 0 });
  });

  it('a draft is kept to its order and to the decimals of the product', async () => {
    const [a, b] = [await shop.released('DESK', 10), await shop.released('DESK', 10)];
    const enter = async (values: Record<string, unknown>) =>
      shop.call('shopFloor', 'POST', '/data/erp_production_report', { work_order: a.id, operation: (await shop.operation(a.id, 10)).id, ...values });
    expect(await enter({ operation: (await shop.operation(b.id, 10)).id })).toMatchObject({ ok: false, status: 409, message: expect.stringContaining(a.number) });
    expect(await enter({ good_quantity: 1.5 })).toMatchObject({ ok: false, status: 400 });
    const never = await shop.draft('DESK', 1);
    expect(await enter({ work_order: never.id, operation: (await shop.operation(never.id, 10)).id })).toMatchObject({ ok: false, status: 409, message: expect.stringContaining(never.number) });
    // Without a reason or with too many it is still a draft.
    const saved = await enter({ good_quantity: 99, scrapped_quantity: 1 });
    expect(saved).toMatchObject({ ok: true });
    const id = (saved.data.record ?? saved.data).id;
    expect(await shop.reportOf(id)).toMatchObject({ product: shop.idOf('DESK'), base_unit: 'H87', status: 'draft' });
    expect(await shop.postReport(id)).toMatchObject(refused('SCRAP_REASON_MISSING'));
    expect(await shop.reportOf(id)).toMatchObject({ status: 'draft', posted_at: null });
  });

  it('who may report, and post what somebody else entered', async () => {
    await shop.holds(FULL);
    const { id } = await shop.released('DESK', 10);
    for (const by of ['clerk', 'fetchesMaterials', 'employee', 'sales'] as const) expect(await shop.report(id, 10, 1, 0, {}, by), by).toMatchObject({ ok: false });
    const mine = await shop.draftReport(id, 10, 1, 0, {}, 'production');
    expect(await shop.postReport(mine, 'shopFloor')).toMatchObject(refused('NOT_ALLOWED'));
    const theirs = await shop.draftReport(id, 10, 1);
    expect(await shop.postReport(theirs, 'production')).toMatchObject({ ok: true });
    expect(await shop.postReport(theirs, 'production')).toMatchObject(refused('ALREADY_POSTED'));
    expect(await shop.reverse(theirs, undefined, 'shopFloor')).toMatchObject({ ok: false });
    expect(await shop.call('production', 'PATCH', `/data/erp_production_report/${theirs}`, { good_quantity: 2 })).toMatchObject({ ok: false });
    expect(await shop.call('production', 'DELETE', `/data/erp_production_report/${theirs}`)).toMatchObject({ ok: false });
  });
});
