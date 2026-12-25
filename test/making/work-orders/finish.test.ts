import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { BILL_OF_DESK, FULL, openJobs, type Jobs } from './jobs';

/** Rules 104 and 108: Finish, Cancel, Copy and Load Bill. */
describe('A work order is finished, cancelled, copied, or loaded again', () => {
  let shop: Jobs;
  beforeAll(async () => {
    shop = await openJobs();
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
  /** What a hook refuses: the platform answers its sentence, and a code of its own. */
  const kept = (message: string) => ({ ok: false, status: 409, message: expect.stringContaining(message) });
  const refused = (code: string, message?: unknown) => ({ ok: false, code, ...(message ? { message } : {}) });
  /** Somebody at work: what Start leaves. */
  const start = async (work_order: string, number: number) => {
    const [{ id: person }] = await shop.rows('sys_user', { email: 'shopfloor@example.com' });
    const operation = (await shop.operation(work_order, number)).id;
    return shop.seed('erp_production_report', { work_order, operation, status: 'draft', person, started_at: new Date().toISOString(), started_key: `${operation} ${person}` });
  };

  it('EX-04-17 the glue was forgotten', async () => {
    await shop.holds(FULL);
    const { id } = await shop.released('DESK', 10);
    await shop.reports(id, 10, 10);
    await shop.reports(id, 20, 10);
    expect(await shop.tryFinish(id)).toMatchObject(refused('WORK_ORDER_NOT_FINISHED', '10 DESK have been made, but no GLUE was issued.'));
    expect(await shop.order(id)).toMatchObject({ status: 'released', open_quantity: 0 });
    expect(await shop.tryFinish(id, true)).toMatchObject({ ok: true });
    expect(await shop.order(id)).toMatchObject({ status: 'finished', finished_on: expect.anything() });
  });

  it('EX-04-18 cancelled once nothing is posted for it any more', async () => {
    await shop.holds(FULL);
    const { id, number } = await shop.released('DESK', 10);
    const report = await shop.reports(id, 10, 1);
    expect(await shop.tryCancel(id)).toMatchObject(
      refused('WORK_ORDER_HAS_POSTINGS', `${number} is not cancelled, because these have been posted for it: ${report.report_number}. Reverse them first, or finish the order.`),
    );
    // As its reversal would leave it.
    await shop.write('erp_production_report', { id: report.id, status: 'reversed' });
    const source = { source_object: 'erp_production_report', source_record: report.id, source_document_number: report.report_number };
    await shop.leaves(id, async ({ operations, materials }) => {
      Object.assign(operations[0], { good_quantity: 0 });
      for (const line of materials.filter((line) => Number(line.taken_quantity))) {
        await shop.moves(line.item, Number(line.taken_quantity), { ...source, source_line: line.id, reason: 'used_in_making' });
        line.taken_quantity = 0;
      }
    });
    expect(await shop.tryCancel(id)).toMatchObject({ ok: true });
    expect(await shop.order(id)).toMatchObject({ status: 'cancelled', open_quantity: 0 });
    expect(await shop.onHand()).toMatchObject({ 'LEG MAIN': 1000 });
    for (const press of [shop.tryRelease, shop.tryReopen, shop.tryFinish, shop.tryCancel, shop.tryLoadBill])
      expect(await press(id)).toMatchObject(refused('WORK_ORDER_IS_CANCELLED', `${number} is cancelled, and that is for good. Copy it to make the same again.`));
  });

  it('EX-04-71 owed at the end', async () => {
    await shop.holds({ ...FULL, LEG: 36 });
    const { id } = await shop.released('DESK', 10);
    await shop.issues(id, 'GLUE', 0.5);
    await shop.reports(id, 10, 10, 0, { LEG: 36 });
    await shop.reports(id, 20, 10);
    expect(await shop.tryFinish(id)).toMatchObject(
      refused('WORK_ORDER_NOT_FINISHED', '10 Assemble: 4 LEG have been used but not yet taken from the stock. A report for this operation takes them, also one without pieces.'),
    );
    await shop.holds({ LEG: 3 });
    await shop.reports(id, 10, 0, 0, { LEG: 3 });
    expect(await shop.tryFinish(id)).toMatchObject(refused('WORK_ORDER_NOT_FINISHED', expect.stringContaining('1 LEG')));
    await shop.finish(id, true);
    expect(await shop.material(id, 'LEG')).toMatchObject({ owed_quantity: 0, used_quantity: 39 });
    expect(await shop.onHand()).not.toHaveProperty('LEG MAIN');
  });

  it('EX-04-83 finished without a question', async () => {
    const idle = await shop.released('DESK', 10);
    expect(await shop.finish(idle.id)).toEqual({});
    await shop.holds(FULL);
    const { id } = await shop.released('DESK', 10);
    await shop.issues(id, 'GLUE', 0.5);
    await shop.reports(id, 10, 10);
    await shop.reports(id, 20, 10);
    expect(await shop.finish(id)).toEqual({});
  });

  it('the answer names pieces that wait, what was taken beyond the pieces, and drafts; started work is taken away', async () => {
    await shop.holds(FULL);
    const { id, number } = await shop.released('DESK', 10);
    await shop.reports(id, 10, 6, 1);
    await shop.reports(id, 20, 4);
    await shop.leaves(id, async ({ materials }) => {
      const leg = materials.find((line) => line.item === shop.idOf('LEG'))!;
      leg.taken_quantity = Number(leg.taken_quantity) + 2;
      const [report] = await shop.rows('erp_production_report', { work_order: id });
      await shop.moves(leg.item, -2, { source_object: 'erp_production_report', source_record: report.id, source_line: leg.id, source_document_number: report.report_number, reason: 'used_in_making' });
    });
    const draft = await shop.issues(id, 'GLUE', 0.1, 'draft');
    const started = await start(id, 20);
    expect(await shop.tryFinish(id)).toMatchObject(refused('WORK_ORDER_NOT_FINISHED', '4 DESK have been made, but no GLUE was issued.'));
    expect(await shop.rows('erp_production_report', { id: started.id })).toHaveLength(1);
    expect(await shop.finish(id, true)).toEqual({ outcome: 'waiting_beyond_drafts', waiting: '20 Check: 2', beyond: 'LEG 2', drafts: draft.issue_number });
    expect(await shop.rows('erp_production_report', { id: started.id })).toHaveLength(0);
    expect(await shop.tryFinish(id)).toMatchObject(refused('WORK_ORDER_IS_FINISHED', `${number} is finished. Reopen it first.`));
  });

  it('a reopened order is finished as it is, and one that was never released is not', async () => {
    const { id } = await shop.released('DESK', 10);
    await shop.reopen(id);
    await shop.finish(id);
    expect(await shop.order(id)).toMatchObject({ status: 'finished', reopened_at: null, reopened_by: null });
    const never = await shop.draft('DESK', 10);
    expect(await shop.tryFinish(never.id)).toMatchObject(refused('WORK_ORDER_IS_DRAFT', expect.stringContaining('has never been released')));
    const started = await shop.released('DESK', 10);
    const { id: report } = await start(started.id, 10);
    expect(await shop.tryCancel(started.id)).toMatchObject({ ok: true });
    expect(await shop.rows('erp_production_report', { id: report })).toHaveLength(0);
    expect(await shop.tryCancel(never.id)).toMatchObject({ ok: true });
  });

  it('EX-04-82 loading the bill again', async () => {
    const { id, number } = await shop.draft('DESK', 10);
    const fiveLegs = { ...BILL_OF_DESK, may_exceed_percent: 5, lines: BILL_OF_DESK.lines.map((line) => (line.item === 'LEG' ? { ...line, quantity: 5 } : line)) };
    await shop.remove('erp_work_order_material', (await shop.material(id, 'SCREW')).id);
    await shop.addMaterial(id, { item: 'OIL', base_quantity: 0.1 });
    const second = await shop.activeBill(fiveLegs);
    expect(await shop.tryLoadBill(id)).toMatchObject({ ok: true });
    expect(await shop.of(id, 'planned_quantity')).toEqual({ TOP: 10, LEG: 40, SCREW: 168, GLUE: 0.5 });
    expect((await shop.materials(id)).map((line) => line.line_number)).toEqual([1, 2, 3, 4]);
    expect(await shop.edit('erp_work_order', id, { bill: second })).toMatchObject({ ok: true });
    expect(await shop.of(id, 'planned_quantity')).toMatchObject({ LEG: 40 });
    expect(await shop.tryLoadBill(id)).toMatchObject({ ok: true });
    expect(await shop.of(id, 'planned_quantity')).toEqual({ TOP: 10, LEG: 50, SCREW: 168, GLUE: 0.5 });
    expect(await shop.operations(id)).toHaveLength(2);
    expect(await shop.order(id)).toMatchObject({ may_exceed_percent: 5, last_line_number: 4 });
    await shop.release(id);
    await shop.reopen(id);
    expect(await shop.tryLoadBill(id)).toMatchObject(refused('BILL_NOT_LOADED', expect.stringContaining(`${number} has been released before`)));
  });

  it('EX-04-119 the wrong product', async () => {
    const top = await shop.activeBill({ item: 'TOP', makes: 1, lines: [{ item: 'BOARD', quantity: 2 }] });
    const { id } = await shop.draft('DESK', 10);
    expect(await shop.edit('erp_work_order', id, { product: shop.idOf('TOP'), bill: top })).toMatchObject(kept('does not change any more'));
    expect(await shop.edit('erp_work_order', id, { bill: null })).toMatchObject({ ok: true });
    expect([(await shop.materials(id)).length, (await shop.operations(id)).length]).toEqual([4, 2]);
    expect(await shop.tryLoadBill(id)).toMatchObject(refused('BILL_NOT_LOADED', expect.stringContaining('names no bill of materials')));
    expect(await shop.remove('erp_work_order', id)).toMatchObject({ ok: true });
    expect(await shop.rows('erp_work_order_material', { work_order: id })).toHaveLength(0);
  });

  it('a copy is a new draft of the same, without dates and without what was reported', async () => {
    await shop.holds(FULL);
    const { id } = await shop.draft('DESK', 7, { start_on: '2026-12-24', due_on: '2026-12-29' });
    await shop.edit('erp_work_order_material', (await shop.material(id, 'LEG')).id, { operation: (await shop.operation(id, 20)).id });
    await shop.edit('erp_work_order_material', (await shop.material(id, 'TOP')).id, { base_quantity: 0 });
    await shop.release(id);
    await shop.reports(id, 10, 7);
    const copy = await shop.copy(id);
    expect(copy).toEqual({ id: expect.any(String), order_number: expect.stringMatching(/^WO-\d{6}$/) });
    expect(await shop.order(copy.id)).toMatchObject({
      status: 'draft', revision: 0, quantity: 7, to_make_quantity: 0, open_quantity: 0, start_on: null, due_on: null, first_released_at: null, last_line_number: 3, product: shop.idOf('DESK'),
    });
    const original = await shop.order(id);
    expect((await shop.order(copy.id)).bill).toBe(original.bill);
    expect(await shop.of(copy.id, 'planned_quantity')).toEqual({ LEG: 28, SCREW: 118, GLUE: 0.35 });
    expect((await shop.operations(copy.id)).map((step) => [step.operation_number, step.name, Number(step.good_quantity), Boolean(step.released)])).toEqual([[10, 'Assemble', 0, false], [20, 'Check', 0, false]]);
    expect((await shop.material(copy.id, 'LEG')).operation).toBe((await shop.operation(copy.id, 20)).id);
    await shop.release(copy.id);
  });

  it('the materials of a copy stay with their operation, also where a draft has two of one number', async () => {
    const { id } = await shop.draft('DESK', 7);
    const [first, second] = await shop.operations(id);
    expect(await shop.edit('erp_work_order_operation', second.id, { operation_number: first.operation_number })).toMatchObject({ ok: true });
    for (const [item, operation] of [['TOP', first.id], ['LEG', second.id]]) await shop.edit('erp_work_order_material', (await shop.material(id, item)).id, { operation });
    const copy = await shop.copy(id);
    const names = new Map((await shop.operations(copy.id)).map((step) => [step.id, step.name]));
    expect([...names.values()].sort()).toEqual([first.name, second.name].sort());
    expect([names.get((await shop.material(copy.id, 'TOP')).operation), names.get((await shop.material(copy.id, 'LEG')).operation)]).toEqual([first.name, second.name]);
  });
});
