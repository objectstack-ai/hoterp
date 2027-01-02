import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { UNITS } from '../../fixtures/stock-company';
import { BILL_OF_DESK, FULL } from '../work-orders/jobs';
import { day, openIssues, type Issues } from './issues';

/** Rules 109 to 112. The numbers are those of docs/stages/04/examples.md. */
describe('Materials are issued for a work order', () => {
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
  /** GLUE by hand, so much for each piece on each line, on an order without a bill. */
  const glued = (product: string, quantity: number, ...each: number[]) =>
    shop.released(product, quantity, { bill: null, lines: each.map((base_quantity) => ({ item: 'GLUE', base_quantity, how_taken: 'by_hand' })) });

  it('EX-04-01 half a kilogram of glue', async () => {
    await shop.holds({ TOP: 12, LEG: 50, SCREW: 200, GLUE: 2 });
    const { id, number } = await shop.released('DESK', 10);
    const issue = await shop.issued(id, [{ item: 'GLUE', batch: 'L1', quantity: 0.5 }]);
    expect(await shop.onHand()).toEqual({ 'GLUE L1 MAIN': 1.5, 'LEG MAIN': 50, 'SCREW MAIN': 200, 'TOP MAIN': 12 });
    expect(await shop.numbersAt(id, GLUE, 'issued', 'used', 'still_needed')).toEqual([0.5, 0.5, 0]);
    expect(await shop.order(id)).toMatchObject({ made_quantity: 0, open_quantity: 10, last_posted_on: expect.stringContaining(day(0)) });
    // The line says now which material it went to, and the ledger row where it came from.
    const [line] = await shop.lines(issue);
    expect(line).toMatchObject({ material: (await shop.material(id, 'GLUE')).id, base_units_per_unit: 1 });
    const { issue_number, status, posted_at } = await shop.issue(issue);
    expect([number, status, Boolean(posted_at)]).toEqual([expect.any(String), 'posted', true]);
    expect((await shop.ledger()).at(-1)).toMatchObject({
      item: 'GLUE', batch: 'L1', warehouse: 'MAIN', quantity: -0.5, reason: 'used_in_making', source_object: 'erp_material_issue', source_record: issue, source_line: line.id,
      source_line_number: 1, source_document_number: issue_number,
    });
    expect(await shop.post(issue)).toMatchObject({ code: 'ALREADY_POSTED' });
  });

  it('EX-04-19 what can be handed out', async () => {
    for (const [batch, expires, quantity] of [['L1', 5, 2], ['L2', 30, 2], ['L0', -1, 3]] as const) {
      await shop.batch('GLUE', batch, day(expires));
      await shop.receive('MAIN', [{ item: 'GLUE', batch, quantity }]);
    }
    const { id } = await shop.released('DESK', 100);
    const { id: draft, outcome, missing } = await shop.issueMaterials(id);
    expect([outcome, missing]).toEqual(['partly', 'GLUE 1 (MAIN)']);
    expect(await shop.linesOf(draft)).toEqual([[GLUE, 'GLUE', null, 4]]);
    expect(await shop.fillIn(draft)).not.toHaveProperty('code');
    expect(await shop.linesOf(draft)).toEqual([[GLUE, 'GLUE', 'L1', 2], [GLUE, 'GLUE', 'L2', 2]]);
    expect(await shop.post(draft)).not.toHaveProperty('code');
    expect(await shop.numbersAt(id, GLUE, 'required', 'issued', 'still_needed')).toEqual([5, 4, 1]);
    const again = await shop.issueMaterials(id);
    expect(again).toMatchObject({ code: 'NOTHING_TO_ISSUE' });
    expect(again.message).toContain('GLUE');
    expect(await shop.drafts(id)).toEqual([]);
  });

  it('EX-04-20 two people press Issue', async () => {
    await shop.holds({ GLUE: 10 });
    const { id } = await shop.released('DESK', 100);
    const answers = await Promise.all([shop.issueMaterials(id), shop.issueMaterials(id, 'fetchesMaterials')]);
    const [draft, ...others] = await shop.drafts(id);
    expect(others).toEqual([]);
    expect(await shop.linesOf(draft.id)).toEqual([[GLUE, 'GLUE', null, 5]]);
    const refused = answers.find(({ code }) => code);
    expect(refused).toMatchObject({ code: 'NOTHING_TO_ISSUE' });
    expect(refused.message).toContain(draft.issue_number);
  });

  it('a second press names the draft and how much is still short', async () => {
    await shop.holds({ GLUE: 3 });
    const { id } = await shop.released('DESK', 100); // needs 5
    expect(await shop.issueMaterials(id)).toMatchObject({ outcome: 'partly', missing: 'GLUE 2 (MAIN)' });
    const [{ issue_number }] = await shop.drafts(id);
    expect((await shop.issueMaterials(id)).message).toContain(`These materials are not in the stock, or are reserved for other orders: GLUE 2 (MAIN).\nThese drafts already hold what is there: ${issue_number}.`);
  });

  it('a draft for another order that has the goods is named alone', async () => {
    await shop.holds({ GLUE: 5 });
    const [a, b] = [await shop.released('DESK', 100, { reserve_stock: 'by_hand' }), await shop.released('DESK', 100, { reserve_stock: 'by_hand' })];
    await shop.issueMaterials(a.id);
    const [{ issue_number }] = await shop.drafts(a.id);
    const { message } = await shop.issueMaterials(b.id);
    expect(message).toContain(`These drafts already hold what is there: ${issue_number}.`);
    expect(message).not.toContain('not in the stock');
  });

  it('EX-04-21 a pail is more than needed', async () => {
    await shop.holds({ GLUE: 10 });
    const { id } = await shop.released('DESK', 10);
    await shop.issued(id, [{ item: 'GLUE', batch: 'L1', quantity: 1, unit: UNITS.pail }]);
    expect(await shop.numbersAt(id, GLUE, 'used', 'still_needed')).toEqual([2.5, 0]);
    await shop.returned(id, [{ item: 'GLUE', batch: 'L1', quantity: 1.9 }]);
    expect(await shop.numbersAt(id, GLUE, 'used', 'more_than_planned')).toEqual([0.6, 0.1]);
    expect(await shop.onHand()).toEqual({ 'GLUE L1 MAIN': 9.4 });
    expect(await shop.tryReturn(id, [{ item: 'GLUE', batch: 'L1', quantity: 0.7 }])).toMatchObject({ code: 'LESS_USED_THAN_ZERO', message: expect.stringContaining('0.6') });
  });

  it('EX-04-23 something nobody planned', async () => {
    await shop.holds({ ...FULL, OIL: 5 });
    const { id } = await shop.released('DESK', 10);
    await shop.issued(id, [{ item: 'OIL', quantity: 0.2 }]);
    expect(await shop.materials(id)).toHaveLength(5);
    expect(await shop.material(id, 'OIL')).toMatchObject({ line_number: 5, how_taken: 'by_hand', warehouse: shop.idOf('MAIN'), base_unit: UNITS.litre, operation: null });
    expect(Boolean((await shop.material(id, 'OIL')).released)).toBe(true);
    expect(await shop.numbersAt(id, 5, 'required', 'issued', 'still_needed', 'more_than_planned')).toEqual([0, 0.2, 0, 0.2]);
    expect((await shop.onHand())['OIL MAIN']).toBe(4.8);
    // The next one goes to the same material, and a line that somebody adds later gets the next number.
    await shop.issued(id, [{ item: 'OIL', quantity: 0.1 }]);
    expect(await shop.of(id, 'issued_quantity')).toEqual({ TOP: 0, LEG: 0, SCREW: 0, GLUE: 0, OIL: 0.3 });
    await shop.reopen(id);
    expect(await shop.addMaterial(id, { item: 'BOARD', base_quantity: 1 })).toMatchObject({ line_number: 6 });
  });

  it('two lines of something nobody planned are one material', async () => {
    await shop.holds({ OIL: 5 });
    const { id } = await shop.released('DESK', 10);
    await shop.issued(id, [{ item: 'OIL', quantity: 0.2 }, { item: 'DESK', quantity: 1 }, { item: 'OIL', quantity: 0.3 }].filter(({ item }) => item === 'OIL'));
    expect((await shop.materials(id)).map((line) => [line.line_number, Number(line.issued_quantity)]).slice(4)).toEqual([[5, 0.5]]);
  });

  it('EX-04-24 two broken legs', async () => {
    await shop.holds(FULL);
    const { id } = await shop.released('DESK', 10);
    await shop.issued(id, [{ item: 'LEG', quantity: 2 }]);
    await shop.reports(id, 10, 10);
    expect(await shop.numbersAt(id, 2, 'taken', 'issued', 'used')).toEqual([40, 2, 42]);
    expect((await shop.onHand())['LEG MAIN']).toBe(958);
    await shop.returned(id, [{ item: 'LEG', quantity: 1 }]);
    expect(await shop.numbersAt(id, 2, 'used', 'still_needed')).toEqual([41, 0]);
    expect((await shop.onHand())['LEG MAIN']).toBe(959);
  });

  it('EX-04-27 old glue', async () => {
    await shop.batch('GLUE', 'L0', day(-1));
    await shop.receive('MAIN', [{ item: 'GLUE', batch: 'L0', quantity: 1 }]);
    const { id } = await shop.released('DESK', 10);
    const draft = await shop.draftIssue(id, { lines: [{ item: 'GLUE', batch: 'L0', quantity: 0.5 }] });
    for (const by of ['clerk', 'manager'] as const) expect(await shop.post(draft, by)).toMatchObject({ code: 'BATCH_EXPIRED' });
    expect(await shop.onHand()).toEqual({ 'GLUE L0 MAIN': 1 });
  });

  it('EX-04-110 old glue, dated back', async () => {
    await shop.batch('GLUE', 'L0', day(-1));
    await shop.receive('MAIN', [{ item: 'GLUE', batch: 'L0', quantity: 1 }], { date: day(-3) });
    const { id } = await shop.released('DESK', 10);
    const draft = await shop.draftIssue(id, { date: day(-2), lines: [{ item: 'GLUE', batch: 'L0', quantity: 0.5 }] });
    expect(await shop.post(draft, 'fetchesMaterials')).toMatchObject({ code: 'BATCH_EXPIRED_SINCE' });
    expect(await shop.post(draft, 'clerk')).toMatchObject({ code: 'BATCH_EXPIRED_SINCE' });
    expect(await shop.post(draft, 'manager')).not.toHaveProperty('code');
    expect(await shop.onHand()).toEqual({ 'GLUE L0 MAIN': 0.5 });
  });

  it('EX-04-75 glue on two lines', async () => {
    await shop.holds({ GLUE: 10 });
    const { id } = await glued('DESK', 10, 0.03, 0.02);
    const went = [];
    for (const quantity of [0.4, 0.1, 0.3, 0.1]) went.push((await shop.linesOf(await shop.issued(id, [{ item: 'GLUE', batch: 'L1', quantity }])))[0][0]);
    expect(went).toEqual([1, 2, 2, 1]);
    expect(await shop.numbersAt(id, 1, 'issued')).toEqual([0.5]);
    expect(await shop.numbersAt(id, 2, 'issued')).toEqual([0.4]);
    expect(await shop.linesOf(await shop.returned(id, [{ item: 'GLUE', batch: 'L1', quantity: 0.45 }]))).toEqual([[1, 'GLUE', 'L1', 0.45]]);
  });

  it('rule 110: the lines of one issue are placed one after the other', async () => {
    await shop.holds({ GLUE: 10 });
    const { id } = await glued('DESK', 10, 0.03, 0.02);
    const issue = await shop.issued(id, [{ material: 1, batch: 'L1', quantity: 0.3 }, { item: 'GLUE', batch: 'L1', quantity: 0.2 }, { item: 'GLUE', batch: 'L1', quantity: 0.1 }]);
    expect((await shop.linesOf(issue)).map(([material]) => material)).toEqual([1, 2, 1]);
  });

  it('EX-04-78 two orders want the same glue', async () => {
    await shop.holds({ GLUE: 6 });
    const [a, b] = [await shop.released('DESK', 100), await shop.released('DESK', 100)];
    const first = await shop.issueMaterials(a.id);
    expect(await shop.linesOf(first.id)).toEqual([[GLUE, 'GLUE', null, 5]]);
    expect(await shop.linesOf((await shop.issueMaterials(b.id)).id)).toEqual([[GLUE, 'GLUE', null, 1]]);
    await shop.fillIn(first.id);
    expect(await shop.post(first.id)).not.toHaveProperty('code');
    const again = await shop.issueMaterials(b.id);
    expect(again).toMatchObject({ code: 'NOTHING_TO_ISSUE' });
    expect(again.message).toContain('GLUE');
    expect(await shop.drafts(b.id)).toHaveLength(1);
  });

  it.each(['finished', 'cancelled'])('rule 112: the draft for an order that is %s holds nothing', async (status) => {
    await shop.holds({ GLUE: 6 });
    const [a, b] = [await shop.released('DESK', 100), await shop.released('DESK', 100)];
    await shop.issueMaterials(a.id);
    expect(await (status === 'finished' ? shop.tryFinish(a.id, true) : shop.tryCancel(a.id))).toMatchObject({ ok: true });
    expect(await shop.drafts(a.id)).toHaveLength(1);
    const { id: draft, outcome } = await shop.issueMaterials(b.id);
    expect(outcome).toBeUndefined();
    expect(await shop.linesOf(draft)).toEqual([[GLUE, 'GLUE', null, 5]]);
  });

  it('EX-04-114 one glue, two lines', async () => {
    await shop.holds({ GLUE: 5 });
    const { id } = await glued('TOP', 10, 0.3, 0.4);
    const { id: draft, issues } = await shop.issueMaterials(id);
    expect(issues).toBe((await shop.issue(draft)).issue_number);
    expect(await shop.linesOf(draft)).toEqual([[1, 'GLUE', null, 3], [2, 'GLUE', null, 2]]);
  });
  it('EX-04-114 in the other case a part comes from another warehouse', async () => {
    await shop.holds({ GLUE: 3 });
    await shop.receive('SHOP', [{ item: 'GLUE', batch: 'L1', quantity: 2 }]);
    const { id } = await glued('TOP', 10, 0.5);
    await shop.draftIssue(id, { warehouse: 'SHOP', lines: [{ item: 'GLUE', quantity: 2 }] });
    const { id: draft, outcome } = await shop.issueMaterials(id);
    expect(outcome).toBeUndefined();
    expect((await shop.issue(draft)).warehouse).toBe(shop.idOf('MAIN'));
    expect(await shop.linesOf(draft)).toEqual([[1, 'GLUE', null, 3]]);
  });

  it('rule 112: a draft for each warehouse', async () => {
    await shop.holds({ GLUE: 3, LEG: 50 });
    await shop.receive('SHOP', [{ item: 'LEG', quantity: 50 }]);
    const { id } = await shop.released('TOP', 10, {
      bill: null,
      lines: [{ item: 'LEG', base_quantity: 1, how_taken: 'by_hand', warehouse: 'SHOP' }, { item: 'GLUE', base_quantity: 0.1, how_taken: 'by_hand' }, { item: 'LEG', base_quantity: 2, how_taken: 'by_hand' }],
    });
    const { issues } = await shop.issueMaterials(id);
    const drafts = (await shop.drafts(id)).sort((a, b) => (a.issue_number < b.issue_number ? -1 : 1));
    expect(issues).toBe(drafts.map(({ issue_number }) => issue_number).join(', '));
    expect(await Promise.all(drafts.map(async (draft) => [shop.codeOf(draft.warehouse), await shop.linesOf(draft.id)])))
      .toEqual([['SHOP', [[1, 'LEG', null, 10]]], ['MAIN', [[2, 'GLUE', null, 1], [3, 'LEG', null, 20]]]]);
  });

  it('EX-04-121 too early for an issue', async () => {
    const order = await shop.draft('DESK', 10);
    const values = { work_order: order.id, warehouse: shop.idOf('MAIN') };
    expect(await shop.call('clerk', 'POST', '/data/erp_material_issue', values)).toMatchObject({ ok: false, status: 409, message: expect.stringContaining(order.number) });
    expect(await shop.remove('erp_work_order', order.id)).toMatchObject({ ok: true });
    const other = await shop.released('DESK', 10);
    await shop.reopen(other.id);
    const draft = await shop.draftIssue(other.id, { lines: [{ item: 'GLUE', quantity: 0.5 }] });
    expect(await shop.post(draft)).toMatchObject({ code: 'WORK_ORDER_NOT_RELEASED' });
    expect(await shop.remove('erp_work_order', other.id)).toMatchObject({ ok: false });
  });

  it('EX-04-124 by hand from now on', async () => {
    await shop.holds(FULL);
    const { id } = await shop.released('DESK', 10);
    await shop.reopen(id);
    expect(await shop.edit('erp_work_order_material', (await shop.material(id, 'LEG')).id, { how_taken: 'by_hand' })).toMatchObject({ ok: true });
    const draft = await shop.draftIssue(id, { lines: [{ material: 2, quantity: 40 }] });
    await shop.release(id);
    expect(await shop.post(draft)).not.toHaveProperty('code');
    await shop.reports(id, 10, 10);
    expect(await shop.onHand()).toMatchObject({ 'LEG MAIN': 960, 'TOP MAIN': 990, 'SCREW MAIN': 832 });
    expect(await shop.numbersAt(id, 2, 'taken', 'still_needed')).toEqual([0, 0]);
  });

  it('rules 5 to 14: an issue is a stock issue', async () => {
    await shop.holds({ GLUE: 1, LEG: 5 });
    const { id } = await shop.released('DESK', 100);
    const tried = async (lines: Parameters<typeof shop.addIssueLine>[1][], others = {}) => shop.post(await shop.draftIssue(id, { lines, ...others }));
    expect(await tried([])).toMatchObject({ code: 'NO_LINES' });
    expect(await tried([{ item: 'GLUE', quantity: 0.5 }])).toMatchObject({ code: 'BATCH_MISSING' });
    expect(await tried([{ item: 'LEG', quantity: 6 }])).toMatchObject({ code: 'NOT_ENOUGH_STOCK' });
    expect(await tried([{ item: 'LEG', quantity: 0.5 }])).toMatchObject({ code: 'TOO_MANY_DECIMALS' });
    expect(await tried([{ item: 'LEG', quantity: 1 }], { date: day(1) })).toMatchObject({ code: 'DATE_IN_FUTURE' });
    expect(await tried([{ item: 'LEG', quantity: 1 }], { date: day(-1) })).toMatchObject({ code: 'NOT_ENOUGH_STOCK_THEN' });
    await shop.closeThrough(day(-1));
    expect(await tried([{ item: 'LEG', quantity: 1 }], { date: day(-1) })).toMatchObject({ code: 'PERIOD_CLOSED' });
    // Whatever was refused has changed nothing.
    expect(await shop.of(id, 'issued_quantity')).toEqual({ TOP: 0, LEG: 0, SCREW: 0, GLUE: 0 });
    expect(await shop.onHand()).toEqual({ 'GLUE L1 MAIN': 1, 'LEG MAIN': 5 });
  });

  it('what a line can be of', async () => {
    await shop.holds({ LEG: 5 });
    const [a, b] = [await shop.released('DESK', 10), await shop.released('DESK', 10)];
    const draft = await shop.draftIssue(a.id, { lines: [] });
    const add = (line: Parameters<typeof shop.addIssueLine>[1]) => shop.addIssueLine(draft, line);
    const says = (status: number, ...words: string[]) => ({ ok: false, status, message: expect.stringMatching(words.join('.*')) });
    expect(await add({ quantity: 1 })).toMatchObject(says(400, 'choose an item'));
    expect(await add({ item: 'ASSEMBLY', quantity: 1 })).toMatchObject(says(400, 'ASSEMBLY', 'service'));
    expect(await add({ item: 'TOP', material: 2, quantity: 1 })).toMatchObject(says(409, 'LEG and not TOP'));
    const theirs = (await shop.material(b.id, 'LEG')).id;
    expect(await shop.call('clerk', 'POST', '/data/erp_material_issue_line', { material_issue: draft, material: theirs, quantity: 1 })).toMatchObject(says(409, `belongs to ${b.number}`));
    expect(await add({ material: 2, quantity: 1 })).toMatchObject({ ok: true });
    expect(await shop.linesOf(draft)).toEqual([[2, 'LEG', null, 1]]);
  });

  it('rule 110: the materials are looked at again when an issue is posted', async () => {
    await shop.holds({ LEG: 5, TOP: 5 });
    const [a, b] = [await shop.released('DESK', 10), await shop.released('DESK', 10)];
    const draft = await shop.draftIssue(a.id, { lines: [{ material: 2, quantity: 1 }] });
    const mine = await shop.material(a.id, 'LEG');
    // Written beneath the app, which keeps a person from it.
    await shop.write('erp_work_order_material', { id: mine.id, item: shop.idOf('OIL') });
    expect(await shop.post(draft)).toMatchObject({ code: 'NOT_THE_MATERIALS_ITEM', message: expect.stringContaining('OIL and not LEG') });
    await shop.write('erp_work_order_material', { id: mine.id, item: shop.idOf('LEG') });
    // A draft can be moved to another order.
    const move = (to: string) => shop.call('clerk', 'PATCH', `/data/erp_material_issue/${draft}`, { work_order: to });
    expect(await move(b.id)).toMatchObject({ ok: true });
    expect(await shop.post(draft)).toMatchObject({ code: 'MATERIAL_NOT_OF_ORDER', message: expect.stringMatching(`belongs to ${a.number}.*for ${b.number}`) });
    expect(await move(a.id)).toMatchObject({ ok: true });
    // One that a line names stays, and stays on its order.
    await shop.reopen(a.id);
    expect(await shop.remove('erp_work_order_material', mine.id)).toMatchObject({ ok: false, status: 409 });
    expect(await shop.edit('erp_work_order_material', mine.id, { work_order: b.id })).toMatchObject({ ok: false });
    await shop.release(a.id);
    expect(await shop.post(draft)).not.toHaveProperty('code');
    expect((await shop.onHand())['LEG MAIN']).toBe(4);
  });

  it('rule 110: an order has at most 200 materials', async () => {
    await shop.holds({ OIL: 5, LEG: 5 });
    const { id, number } = await shop.draft('DESK', 1, { bill: null });
    for (let i = 0; i < 199; i++) await shop.seed('erp_work_order_material', { work_order: id, line_number: i + 1, item: shop.idOf('SCREW'), base_unit: (await shop.row('erp_item', shop.idOf('SCREW'))).base_unit, base_quantity: 1, how_taken: 'by_hand', warehouse: shop.idOf('MAIN') });
    await shop.release(id);
    // The last one that finds room, and one too many.
    await shop.issued(id, [{ item: 'OIL', quantity: 1 }]);
    const refused = await shop.post(await shop.draftIssue(id, { lines: [{ item: 'LEG', quantity: 1 }] }));
    expect(refused).toMatchObject({ code: 'TOO_MANY_MATERIALS', message: expect.stringContaining(number) });
    await shop.issued(id, [{ item: 'OIL', quantity: 1 }]);
    expect(await shop.materials(id)).toHaveLength(200);
  });
});
