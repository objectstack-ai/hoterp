import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { BILL_OF_DESK, FULL } from '../work-orders/jobs';
import { day, openIssues, type Issues } from './issues';

/** Rules 113, 120 and 121. The numbers are those of docs/stages/04/examples.md. */
describe('Materials come back from a work order, and issues are reversed', () => {
  let shop: Issues;
  beforeAll(async () => {
    shop = await openIssues();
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
  const GLUE = 4;
  const some = (quantity: number, batch = 'L1') => [{ item: 'GLUE', batch, quantity }];

  it('EX-04-22 the batch that was not used', async () => {
    await shop.holds({ GLUE: 5 });
    await shop.batch('GLUE', 'L2', day(30));
    await shop.receive('MAIN', some(5, 'L2'));
    const { id } = await shop.released('DESK', 10);
    await shop.issued(id, some(0.5));
    const refused = await shop.tryReturn(id, some(0.1, 'L2'));
    expect(refused).toMatchObject({ code: 'LESS_USED_THAN_ZERO' });
    expect(refused.message).toContain('L2');
    // Naming the material does not help.
    expect(await shop.tryReturn(id, [{ material: GLUE, batch: 'L2', quantity: 0.1 }])).toMatchObject({ code: 'LESS_USED_THAN_ZERO' });
    expect(await shop.onHand()).toEqual({ 'GLUE L1 MAIN': 4.5, 'GLUE L2 MAIN': 5 });
  });

  it('EX-04-43 glue that came back', async () => {
    await shop.holds({ GLUE: 1 });
    const { id } = await shop.released('DESK', 10);
    await shop.issued(id, some(0.4));
    await shop.returned(id, some(0.4));
    expect(await shop.numbersAt(id, GLUE, 'issued', 'returned', 'used', 'still_needed')).toEqual([0.4, 0.4, 0, 0.5]);
    expect((await shop.ledger()).at(-1)).toMatchObject({ quantity: 0.4, reason: 'brought_back' });
  });

  it('EX-04-47 the glue has come back', async () => {
    await shop.holds(FULL);
    const { id } = await shop.released('DESK', 10);
    const issue = await shop.issued(id, some(0.5));
    const back = await shop.returned(id, some(0.2));
    expect(await shop.reverse(issue)).toMatchObject({ code: 'LESS_USED_THAN_ZERO' });
    expect((await shop.issue(issue)).status).toBe('posted');
    const reversal = await shop.reverse(back);
    expect(reversal).not.toHaveProperty('code');
    expect(await shop.issue(reversal.id)).toMatchObject({ status: 'reversal', kind: 'return', reverses: back, issue_number: reversal.issue_number, work_order: id });
    expect(await shop.reverse(issue)).not.toHaveProperty('code');
    expect((await shop.onHand())['GLUE L1 MAIN']).toBe(100);
    expect(await shop.numbersAt(id, GLUE, 'issued', 'returned', 'used', 'still_needed')).toEqual([0, 0, 0, 0.5]);
    expect((await shop.quantities()).slice(-4)).toEqual([-0.5, 0.2, -0.2, 0.5]);
    expect(await shop.reverse(issue)).toMatchObject({ code: 'ALREADY_REVERSED' });
    expect(await shop.reverse(reversal.id)).toMatchObject({ code: 'IS_A_REVERSAL' });
  });

  it('rule 113: as much of the other batch does not make up for it', async () => {
    await shop.holds({ GLUE: 5 });
    await shop.batch('GLUE', 'L2', day(30));
    await shop.receive('MAIN', some(5, 'L2'));
    const { id } = await shop.released('DESK', 10);
    const first = await shop.issued(id, some(0.5));
    const both = await shop.issued(id, [...some(0.3), ...some(0.3, 'L2')]);
    await shop.returned(id, some(0.6));
    // 0.8 less 0.6 of L1 is left. The first issue had 0.5 of it, the second 0.3.
    expect(await shop.reverse(first)).toMatchObject({ code: 'LESS_USED_THAN_ZERO', message: expect.stringContaining('L1') });
    expect(await shop.reverse(both)).toMatchObject({ code: 'LESS_USED_THAN_ZERO', message: expect.stringContaining('L1') });
    expect(await shop.numbersAt(id, GLUE, 'issued', 'returned', 'used')).toEqual([1.1, 0.6, 0.5]);
  });

  it('rule 120: an issue of many lines is taken back line by line', async () => {
    await shop.holds({ ...FULL, OIL: 3 });
    const { id } = await shop.released('DESK', 10);
    const issue = await shop.issued(id, [...some(0.2), { item: 'OIL', quantity: 1 }, { item: 'LEG', quantity: 3 }, ...some(0.1), { item: 'OIL', quantity: 0.5 }]);
    const { id: reversal } = await shop.reverse(issue);
    expect((await shop.linesOf(reversal)).map(([, item, , quantity]) => [item, quantity])).toEqual([['GLUE', 0.2], ['OIL', 1], ['LEG', 3], ['GLUE', 0.1], ['OIL', 0.5]]);
    expect(await shop.of(id, 'issued_quantity')).toEqual({ TOP: 0, LEG: 0, SCREW: 0, GLUE: 0, OIL: 0 });
    expect(await shop.onHand()).toEqual({ 'GLUE L1 MAIN': 100, 'LEG MAIN': 1000, 'OIL MAIN': 3, 'SCREW MAIN': 1000, 'TOP MAIN': 1000 });
  });

  it('EX-04-83 what was reversed does not keep an order open', async () => {
    await shop.holds({ ...FULL, OIL: 5 });
    const { id } = await shop.released('DESK', 10);
    await shop.reverse(await shop.issued(id, [{ item: 'OIL', quantity: 0.2 }]));
    await shop.issued(id, some(0.5));
    await shop.reports(id, 10, 10);
    await shop.reports(id, 20, 10);
    await shop.finish(id);
    expect(await shop.order(id)).toMatchObject({ status: 'finished' });
  });

  it('EX-04-89 return before reverse', async () => {
    await shop.holds(FULL);
    const { id } = await shop.released('DESK', 10);
    await shop.reports(id, 10, 10);
    const back = await shop.returned(id, [{ item: 'LEG', quantity: 5 }]);
    expect(await shop.numbersAt(id, 2, 'taken', 'returned', 'used')).toEqual([40, 5, 35]);
    expect(await shop.reverse(back)).not.toHaveProperty('code');
    expect(await shop.numbersAt(id, 2, 'taken', 'returned', 'used')).toEqual([40, 0, 40]);
    expect((await shop.onHand())['LEG MAIN']).toBe(960);
  });

  it('EX-04-115 Return pressed twice', async () => {
    await shop.holds(FULL);
    const { id } = await shop.released('DESK', 10);
    await shop.issued(id, some(0.5));
    const first = await shop.returnMaterials(id);
    expect((await shop.issue(first.id)).kind).toBe('return');
    expect(await shop.linesOf(first.id)).toEqual([[GLUE, 'GLUE', 'L1', 0.5]]);
    expect(await shop.returnMaterials(id)).toMatchObject({ code: 'NOTHING_TO_BRING_BACK', message: expect.stringContaining(first.issues) });
    const [{ id: line }] = await shop.lines(first.id);
    expect(await shop.call('clerk', 'PATCH', `/data/erp_material_issue_line/${line}`, { quantity: 0.2 })).toMatchObject({ ok: true });
    const second = await shop.returnMaterials(id);
    expect(await shop.linesOf(second.id)).toEqual([[GLUE, 'GLUE', 'L1', 0.3]]);
    for (const draft of [first, second]) expect(await shop.post(draft.id)).not.toHaveProperty('code');
    expect(await shop.numbersAt(id, GLUE, 'used')).toEqual([0]);
    expect((await shop.onHand())['GLUE L1 MAIN']).toBe(100);
    const last = await shop.returnMaterials(id);
    expect(last).toMatchObject({ code: 'NOTHING_TO_BRING_BACK' });
    expect(last.message).not.toContain(first.issues);
  });

  describe('through no day more comes back than had left', () => {
    const legs = (quantity: number) => [{ item: 'LEG', quantity }];
    const back = async (id: string, quantity: number, date: string) => shop.post(await shop.draftIssue(id, { kind: 'return', date, lines: legs(quantity) }));
    const told = (message: string) => ({ code: 'CAME_BACK_TOO_EARLY', message: expect.stringContaining(message) });
    /** An order for which LEG was issued on these days. */
    const issuedOn = async (...issues: [number, number][]) => {
      await shop.receive('MAIN', [{ item: 'LEG', quantity: 100 }], { date: day(-9) });
      const { id, number: order_number } = await shop.released('DESK', 10);
      const left: string[] = [];
      for (const [quantity, ago] of issues) left.push(await shop.issued(id, legs(quantity), { date: day(ago) }));
      return { id, order_number, left };
    };
    const numberOf = async (issue: string) => (await shop.issue(issue)).issue_number as string;

    it('EX-04-146 brought back before it was issued', async () => {
      const { id, order_number } = await issuedOn([4, -3], [9, -1]);
      const draft = await shop.draftIssue(id, { kind: 'return', date: day(-2), lines: legs(6) });
      expect(await shop.post(draft)).toEqual({
        code: 'CAME_BACK_TOO_EARLY',
        message: `LEG cannot come back like this: through ${day(-2)}, 4 had left for ${order_number}, and 6 would have come back, the last of it with ${await numberOf(draft)}. Correct the date or the quantity.`,
      });
      expect((await shop.issue(draft)).status).toBe('draft');
      expect(await shop.of(id, 'returned_quantity')).toMatchObject({ LEG: 0 });
      expect(await back(id, 4, day(-2))).not.toHaveProperty('code');
      expect(await back(id, 6, day(-1))).not.toHaveProperty('code');
    });

    it('a return with an early day is counted on the later days too, and the message names the last one up to the first day that is wrong', async () => {
      const { id } = await issuedOn([5, -6], [5, -1]);
      const later = await shop.returned(id, legs(4), { date: day(-3) });
      const draft = await shop.draftIssue(id, { kind: 'return', date: day(-5), lines: legs(3) });
      const refused = await shop.post(draft);
      expect(refused).toMatchObject(told(`through ${day(-3)}, 5 had left`));
      expect(refused.message).toContain(`7 would have come back, the last of it with ${await numberOf(later)}`);
      expect(await back(id, 1, day(-5))).not.toHaveProperty('code');
      // The whole day counts, whichever was posted first.
      expect(await back(id, 5, day(-1))).not.toHaveProperty('code');
    });

    it('EX-04-148 the return comes first', async () => {
      const { id, order_number, left: [first] } = await issuedOn([10, -5]);
      const returned = await shop.returned(id, legs(10), { date: day(-3) });
      await shop.issued(id, legs(10), { date: day(-1) });
      expect(await shop.reverse(first)).toEqual({
        code: 'CAME_BACK_TOO_EARLY',
        message: `${await numberOf(first)} cannot be reversed: without it, 0 LEG had left for ${order_number} through ${day(-3)}, but 10 had come back. Reverse ${await numberOf(returned)} first.`,
      });
      expect((await shop.issue(first)).status).toBe('posted');
      expect(await shop.reverse(returned)).not.toHaveProperty('code');
      expect(await shop.reverse(first)).not.toHaveProperty('code');
      expect(await shop.of(id, 'used_quantity')).toMatchObject({ LEG: 10 });
    });

    it('each batch by itself', async () => {
      for (const batch of ['L1', 'L2']) await shop.batch('GLUE', batch, day(30));
      await shop.receive('MAIN', [...some(5), ...some(5, 'L2')], { date: day(-9) });
      const { id } = await shop.released('DESK', 10);
      const first = await shop.issued(id, some(0.5), { date: day(-5) });
      await shop.issued(id, [...some(0.5), ...some(0.5, 'L2')], { date: day(-1) });
      const early = async (batch: string) => shop.post(await shop.draftIssue(id, { kind: 'return', date: day(-3), lines: some(0.4, batch) }));
      expect(await early('L2')).toMatchObject(told('GLUE of batch L2 cannot come back like this'));
      expect(await early('L1')).not.toHaveProperty('code');
      expect(await shop.reverse(first)).toMatchObject(told('GLUE of batch L1 had left'));
    });

    it('what a report took counts, and is not taken back before what came back of it', async () => {
      await shop.receive('MAIN', Object.entries(FULL).filter(([item]) => item !== 'GLUE').map(([item, quantity]) => ({ item, quantity })), { date: day(-9) });
      const { id } = await shop.released('DESK', 10);
      const report = await shop.create('shopFloor', 'erp_production_report', { work_order: id, operation: (await shop.operation(id, 10)).id, good_quantity: 5, report_date: day(-5) });
      expect(await shop.press('erp_production_report', 'erp_post_production_report', report.id, 'shopFloor')).toMatchObject({ ok: true }); // takes 20 LEG
      const reverseReport = () => shop.press('erp_production_report', 'erp_reverse_production_report', report.id, 'production');
      expect(await back(id, 21, day(-4))).toHaveProperty('code');
      const returned = await shop.returned(id, legs(20), { date: day(-3) });
      await shop.issued(id, legs(20), { date: day(-1) });
      expect(await reverseReport()).toMatchObject(told(`Reverse ${await numberOf(returned)} first`));
      expect(await shop.reverse(returned)).not.toHaveProperty('code');
      expect(await reverseReport()).toMatchObject({ ok: true });
    });

    it('what was posted before this rule stays, and stops nothing that does not make it worse', async () => {
      const { id, left: [first] } = await issuedOn([4, -4], [9, -1]);
      const old = await shop.returned(id, legs(6), { date: day(-1) });
      await shop.write('erp_material_issue', { id: old, issue_date: day(-3) });
      for (const row of await shop.rows('erp_stock_ledger', { source_record: old })) await shop.write('erp_stock_ledger', { id: row.id, ledger_date: day(-3) });
      expect(await back(id, 1, day(-2))).toMatchObject(told(`through ${day(-2)}, 4 had left`));
      expect(await back(id, 1, day(-1))).not.toHaveProperty('code');
      expect(await shop.reverse(first)).toMatchObject(told(`through ${day(-3)}, but 6 had come back`));
      const third = await shop.issued(id, legs(2), { date: day(-1) });
      expect(await shop.reverse(third)).not.toHaveProperty('code');
      expect(await shop.reverse(old)).not.toHaveProperty('code');
      expect(await shop.reverse(first)).not.toHaveProperty('code');
    });

    it('of several days that would be wrong the message names the first', async () => {
      const { id, order_number } = await issuedOn([5, -6], [5, -1]);
      const first = await shop.returned(id, legs(2), { date: day(-4) });
      await shop.returned(id, legs(2), { date: day(-2) });
      // Through T-4 it would be 6 of 5, through T-2 8 of 5.
      expect(await back(id, 4, day(-5))).toMatchObject(told(`through ${day(-4)}, 5 had left for ${order_number}, and 6 would have come back, the last of it with ${await numberOf(first)}.`));
    });

    it('of several returns on one day the message names the one posted last', async () => {
      const { id } = await issuedOn([5, -6], [5, -1]);
      await shop.returned(id, legs(3), { date: day(-3) });
      const second = await shop.returned(id, legs(1), { date: day(-3) });
      // The one that is being posted is the last of its day.
      const draft = await shop.draftIssue(id, { kind: 'return', date: day(-3), lines: legs(2) });
      expect(await shop.post(draft)).toMatchObject(told(`6 would have come back, the last of it with ${await numberOf(draft)}.`));
      expect(await back(id, 2, day(-5))).toMatchObject(told(`through ${day(-3)}, 5 had left`));
      expect((await back(id, 2, day(-5))).message).toContain(`6 would have come back, the last of it with ${await numberOf(second)}.`);
    });
  });

  it('rule 113: a draft for each warehouse when the order names none', async () => {
    await shop.holds(FULL);
    await shop.receive('SHOP', [{ item: 'LEG', quantity: 50 }]);
    const materials = [{ item: 'GLUE', warehouse: 'MAIN' }, { item: 'LEG', warehouse: 'SHOP' }, { item: 'SCREW', warehouse: 'MAIN' }];
    const back = async (named: boolean) => {
      const { id } = await shop.draftWorkOrder({ product: 'DESK', quantity: 10, bill: null, material_warehouse: named ? shop.idOf('MAIN') : null });
      for (const { item, warehouse } of materials)
        await shop.create('production', 'erp_work_order_material', { work_order: id, item: shop.idOf(item), warehouse: shop.idOf(warehouse), base_quantity: 1, how_taken: 'by_hand' });
      await shop.release(id);
      await shop.issued(id, [...some(1), { item: 'SCREW', quantity: 3 }]);
      await shop.issued(id, [{ item: 'LEG', quantity: 2 }], { warehouse: 'SHOP' });
      const answer = await shop.returnMaterials(id);
      const drafts = (await shop.drafts(id)).sort((a, b) => (a.issue_number < b.issue_number ? -1 : 1));
      expect(answer).toMatchObject({ id: drafts[0].id, issues: drafts.map(({ issue_number }) => issue_number).join(', ') });
      return Promise.all(drafts.map(async (draft) => [shop.codeOf(draft.warehouse), await shop.linesOf(draft.id)]));
    };
    expect(await back(false)).toEqual([['MAIN', [[1, 'GLUE', 'L1', 1], [3, 'SCREW', null, 3]]], ['SHOP', [[2, 'LEG', null, 2]]]]);
    expect(await back(true)).toEqual([['MAIN', [[1, 'GLUE', 'L1', 1], [2, 'LEG', null, 2], [3, 'SCREW', null, 3]]]]);
  });

  it('rule 117: an inactive item is still brought back', async () => {
    await shop.holds(FULL);
    const { id } = await shop.released('DESK', 10);
    await shop.issued(id, some(0.5));
    const active = (is: boolean) => shop.write('erp_item', { id: shop.idOf('GLUE'), active: is });
    await active(false);
    try {
      await shop.returned(id, some(0.1));
    } finally {
      await active(true);
    }
    expect((await shop.onHand())['GLUE L1 MAIN']).toBe(99.6);
  });

  it('rule 18: when an issue can be reversed', async () => {
    await shop.holds(FULL);
    const { id } = await shop.released('DESK', 10);
    const draft = await shop.draftIssue(id, { lines: some(0.5) });
    expect(await shop.reverse(draft)).toMatchObject({ code: 'NOT_POSTED' });
    await shop.post(draft);
    expect(await shop.reverse(draft, 'clerk')).toMatchObject({ code: 'PERMISSION_DENIED' });
    expect(await shop.reverse(draft, 'manager', { issue_date: day(-1) })).toMatchObject({ code: 'REVERSED_TOO_EARLY' });
    expect(await shop.reverse(draft, 'manager', { issue_date: day(1) })).toMatchObject({ code: 'DATE_IN_FUTURE' });
    await shop.reopen(id);
    expect(await shop.reverse(draft)).toMatchObject({ code: 'WORK_ORDER_NOT_RELEASED' });
    await shop.release(id);
    expect(await shop.reverse(draft)).not.toHaveProperty('code');
  });
});
