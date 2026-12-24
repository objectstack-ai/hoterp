import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { countroom } from '../../counts/countroom';
import { day } from '../../fixtures/stock-company';
import type { Stockroom } from '../../movements/stockroom';
import { BILL_OF_DESK, FULL, numbers } from '../work-orders/jobs';
import { openFloor, refused, type Floor } from './floor';

/** Rules 120 and 121. The numbers are those of docs/stages/04/examples.md. */
describe('A report is reversed', () => {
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
  const done = async (id: string, date?: string) => shop.good(shop.reverse(id, date));

  it('EX-04-18 cancelled once nothing is posted for it any more', async () => {
    await shop.holds(FULL);
    const { id } = await shop.released('DESK', 10);
    const report = await shop.did(id, 10, 1);
    expect(await shop.tryCancel(id)).toMatchObject(refused('WORK_ORDER_HAS_POSTINGS', expect.stringContaining(report.report_number)));
    await done(report.id);
    expect(await shop.tryCancel(id)).toMatchObject({ ok: true });
    expect(await shop.onHand()).toMatchObject({ 'LEG MAIN': 1000 });
  });

  it('EX-04-44 the wrong order round', async () => {
    await shop.holds(FULL);
    const { id } = await shop.released('DESK', 10);
    await shop.did(id, 10, 6);
    const second = await shop.did(id, 10, 4);
    const check = await shop.did(id, 20, 10);
    expect(await shop.reverse(second.id)).toMatchObject(refused('MORE_THAN_GIVEN', expect.stringContaining('20 Check')));
    expect(await shop.reportOf(second.id)).toMatchObject({ status: 'posted' });
    await done(check.id);
    const { id: reversal, report_number } = await done(second.id);
    expect(await shop.onHand()).toEqual({ 'GLUE L1 MAIN': 100, 'LEG MAIN': 976, 'SCREW MAIN': 899, 'TOP MAIN': 994 });
    expect([(await shop.progress(id, 10))[0], (await shop.progress(id, 20))[0]]).toEqual([6, 0]);
    expect(await shop.order(id)).toMatchObject({ open_quantity: 10, made_quantity: 0 });

    // The reversal is a document of its own, whose rows name what they reverse.
    expect(await shop.reportOf(reversal)).toMatchObject({ status: 'reversal', reverses: second.id, good_quantity: 4, posted_at: expect.anything(), started_key: null });
    expect(await shop.reportOf(second.id)).toMatchObject({ status: 'reversed' });
    const ledger = await shop.ledger();
    const rows = ledger.filter(({ source_record }) => source_record === reversal);
    expect(rows.map(({ item, quantity, reason, source_document_number }) => [item, quantity, reason, source_document_number])).toEqual([
      ['TOP', 4, 'used_in_making', report_number], ['LEG', 16, 'used_in_making', report_number], ['SCREW', 67, 'used_in_making', report_number],
    ]);
    for (const row of rows) expect(ledger.find(({ id }) => id === row.reverses)).toMatchObject({ source_record: second.id, source_line: row.source_line, quantity: -row.quantity });

    expect(await shop.reverse(second.id)).toMatchObject(refused('ALREADY_REVERSED'));
    expect(await shop.reverse(reversal)).toMatchObject(refused('IS_A_REVERSAL'));
    expect(await shop.reverse(await shop.draftReport(id, 10, 1))).toMatchObject(refused('NOT_POSTED'));
  });

  it('EX-04-45 the rounding evens out, and EX-04-72 a report of minutes alone takes what is left', async () => {
    for (const minutesFirst of [false, true]) {
      await shop.holds({ TOP: 10, LEG: 40, SCREW: 168 });
      const { id } = await shop.released('DESK', 10);
      const screws = async () => (await shop.of(id, 'taken_quantity')).SCREW;
      const first = await shop.did(id, 10, 3);
      expect(await screws()).toBe(51);
      await shop.did(id, 10, 3);
      expect(await screws()).toBe(101);
      await shop.did(id, 10, 4);
      expect(await screws()).toBe(168);
      await done(first.id);
      expect(await screws()).toBe(117);
      expect((await shop.of(id, 'owed_quantity')).SCREW).toBe(1);
      if (minutesFirst) {
        await shop.did(id, 10, 0, 0, { minutes: 30 });
        expect(await screws()).toBe(118);
      }
      await shop.did(id, 10, 1);
      expect(await screws()).toBe(135);
      await shop.did(id, 10, 2);
      expect(await screws()).toBe(168);
    }
  });

  it('EX-04-46 already sold', async () => {
    await shop.holds(FULL);
    const { id } = await shop.released('DESK', 10);
    await shop.did(id, 10, 10);
    const check = await shop.did(id, 20, 10);
    await shop.issue('MAIN', [{ item: 'DESK', quantity: 5 }]);
    expect(await shop.reverse(check.id)).toMatchObject(refused('NOT_ENOUGH_STOCK', expect.stringContaining('DESK')));
    expect((await shop.onHand())['DESK MAIN']).toBe(5);
  });

  it('EX-04-48 a count and a reversed report', async () => {
    await shop.holds(FULL);
    const count = countroom(shop as unknown as Stockroom);
    for (const reversed of [true, false]) {
      const legs = (await shop.onHand())['LEG MAIN'];
      const { id } = await shop.released('DESK', 10);
      const report = await shop.did(id, 10, 10);
      const { id: counted } = await count.startCount();
      await count.add(counted, 'LEG', legs - 40);
      if (reversed) {
        await done(report.id);
        expect(await count.postCount(counted)).toMatchObject({ ok: false, message: expect.stringContaining('LEG') });
        await count.change(counted, { counted_at: new Date().toISOString() });
      } else {
        await shop.did((await shop.released('DESK', 1)).id, 10, 1);
        expect(await count.postCount(counted)).toMatchObject({ ok: true });
        expect((await shop.onHand())['LEG MAIN']).toBe(legs - 44);
      }
    }
  });

  it('goods that were counted since are named', async () => {
    await shop.holds(FULL);
    const count = countroom(shop as unknown as Stockroom);
    const { id } = await shop.released('DESK', 10);
    const report = await shop.did(id, 10, 10);
    const { id: counted } = await count.startCount();
    await count.add(counted, 'LEG', 960);
    expect(await count.postCount(counted)).toMatchObject({ ok: true });
    expect(await done(report.id)).toMatchObject({ outcome: 'count_again', count_again: expect.stringMatching(/^LEG @ MAIN \(SC-/) });
    expect(Object.keys(await shop.toCountAgain())).toEqual(['LEG MAIN']);
  });

  const scrapThatWasNone = async () => {
    await shop.holds(FULL);
    const { id } = await shop.released('DESK', 10);
    await shop.did(id, 10, 10);
    const wrong = await shop.did(id, 20, 9, 1);
    await shop.did(id, 10, 1);
    await done(wrong.id);
    return id;
  };

  it('EX-04-77 the scrap that was none', async () => {
    const id = await scrapThatWasNone();
    expect(await shop.report(id, 20, 11)).toMatchObject(refused('MORE_THAN_WANTED', expect.stringContaining('10')));
    await shop.did(id, 20, 10);
    expect((await shop.onHand())['DESK MAIN']).toBe(10);
    expect((await shop.progress(id, 20)).slice(3)).toEqual([1, 0]);
  });

  it('EX-04-103 released again without a change', async () => {
    const id = await scrapThatWasNone();
    await shop.reopen(id);
    await shop.release(id);
    await shop.reopen(id);
    await shop.edit('erp_work_order', id, { quantity: 9 });
    expect(await shop.tryRelease(id)).toMatchObject({ ok: false, message: expect.stringMatching(/11[^]*9/) });
  });

  it('EX-04-89 return before reverse', async () => {
    await shop.holds(FULL);
    const { id } = await shop.released('DESK', 10);
    const report = await shop.did(id, 10, 10);
    // What a posted return of 5 LEG leaves, and then its reversal.
    const legs = await shop.material(id, 'LEG');
    const back = await shop.seed('erp_material_issue', { kind: 'return', work_order: id, warehouse: shop.idOf('MAIN'), status: 'posted' });
    const { id: line } = await shop.seed('erp_material_issue_line', { material_issue: back.id, line_number: 1, material: legs.id, item: legs.item, quantity: 5, unit: legs.base_unit, base_quantity: 5, base_unit: legs.base_unit });
    const source = { source_object: 'erp_material_issue', source_record: back.id, source_line: line, source_document_number: back.issue_number, reason: 'used_in_making' };
    const returned = (quantity: number) => shop.leaves(id, async ({ materials }) => {
      const mine = materials.find((other) => other.id === legs.id)!;
      mine.returned_quantity = numbers.fromWhole(numbers.whole(mine.returned_quantity) + numbers.whole(quantity));
      await shop.moves(legs.item, quantity, source);
    });
    await returned(5);
    expect(await shop.reverse(report.id)).toMatchObject(refused('LESS_USED_THAN_ZERO', expect.stringContaining('LEG')));
    await shop.write('erp_material_issue', { id: back.id, status: 'reversed' });
    await returned(-5);
    await done(report.id);
    expect((await shop.onHand())['LEG MAIN']).toBe(1000);
  });

  it('EX-04-101 more came back than was needed', async () => {
    await shop.holds({ TOP: 10, LEG: 20, SCREW: 1000 });
    const { id } = await shop.released('DESK', 10);
    const first = await shop.did(id, 10, 6, 0, { report_anyway: true });
    await shop.holds({ LEG: 40 });
    await shop.did(id, 10, 4);
    await done(first.id);
    expect((await shop.onHand())['LEG MAIN']).toBe(40);
    expect(await shop.of(id, 'taken_quantity')).toMatchObject({ LEG: 20, SCREW: 67 });
    expect(await shop.of(id, 'owed_quantity')).toMatchObject({ LEG: 0, SCREW: 1 });
    await shop.did(id, 10, 6);
    expect(await shop.onHand()).toEqual({ 'LEG MAIN': 20, 'SCREW MAIN': 832 });
    expect(await shop.of(id, 'owed_quantity')).toMatchObject({ TOP: 0, LEG: 0, SCREW: 0 });
  });

  it('the date of a reversal, and an order that is not released', async () => {
    await shop.receive('MAIN', ['TOP', 'LEG', 'SCREW'].map((item) => ({ item, quantity: 200 })), { date: day(-9) });
    const { id } = await shop.released('DESK', 10);
    const report = await shop.good(shop.dated(day(-3), id, 10, 2));
    expect(await shop.reverse(report.id, day(-4))).toMatchObject(refused('REVERSED_TOO_EARLY'));
    expect(await shop.reverse(report.id, day(1))).toMatchObject(refused('DATE_IN_FUTURE'));
    await shop.reopen(id);
    expect(await shop.reverse(report.id)).toMatchObject(refused('WORK_ORDER_NOT_RELEASED'));
    await shop.release(id);
    await shop.closeThrough(day(-2));
    expect(await shop.reverse(report.id, day(-3))).toMatchObject(refused('PERIOD_CLOSED'));
    const { id: reversal } = await done(report.id, day(-1));
    expect(String((await shop.reportOf(reversal)).report_date).slice(0, 10)).toBe(day(-1));
    expect(await shop.onHand()).toEqual({ 'TOP MAIN': 200, 'LEG MAIN': 200, 'SCREW MAIN': 200 });
  });
});
