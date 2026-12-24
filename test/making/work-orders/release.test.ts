import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { UNITS } from '../../fixtures/stock-company';
import { BILL_OF_DESK, openJobs, type Jobs } from './jobs';

/** Rules 104 to 106. The numbers are those of docs/stages/04/examples.md. */
describe('A work order takes its bill of materials, and is released', () => {
  let shop: Jobs;
  beforeAll(async () => {
    shop = await openJobs();
  });
  afterAll(() => shop?.close());
  beforeEach(() => shop.empty());
  afterEach(async () => {
    await shop.addsUp();
    await shop.workAddsUp();
  });
  const steps = async (order: string) => (await shop.operations(order)).map(({ operation_number, name, planned_minutes, reported }) => [operation_number, name, Number(planned_minutes), Boolean(reported)]);

  it('EX-04-01 what ten desks need, and how long they take', async () => {
    await shop.activeBill(BILL_OF_DESK);
    await shop.holds({ TOP: 12, LEG: 50, SCREW: 200, GLUE: 2 });
    const { id, number } = await shop.draft('DESK', 10);
    expect(await shop.tryRelease(id)).toMatchObject({ ok: true, data: {} });
    expect(await shop.of(id, 'required_quantity')).toEqual({ TOP: 10, LEG: 40, SCREW: 168, GLUE: 0.5 });
    expect(await shop.of(id, 'still_needed_quantity')).toEqual({ TOP: 10, LEG: 40, SCREW: 168, GLUE: 0.5 });
    expect(await steps(id)).toEqual([[10, 'Assemble', 125, true], [20, 'Check', 30, true]]);
    expect((await shop.operations(id)).map((step) => [Number(step.ready_quantity), Number(step.left_to_do_quantity)])).toEqual([[10, 10], [0, 10]]);
    expect(await shop.order(id)).toMatchObject({ order_number: number, status: 'released', revision: 1, to_make_quantity: 10, made_quantity: 0, open_quantity: 10 });
  });

  it('EX-04-03 an order without operations gets one', async () => {
    await shop.activeBill({ item: 'TOP', makes: 1, lines: [{ item: 'BOARD', quantity: 2 }] });
    await shop.holds({ BOARD: 20 });
    const { id } = await shop.released('TOP', 8);
    expect(await steps(id)).toEqual([[10, 'Make', 0, true]]);
    await shop.reports(id, 10, 8);
    expect(await shop.onHand()).toEqual({ 'TOP MAIN': 8, 'BOARD MAIN': 4 });
  });

  it('the operation that an order gets is named in the language of the company', async () => {
    const speaks = async (locale: string) => {
      const answer = await shop.stack.raw('/api/settings/localization', {
        method: 'PUT',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${await shop.stack.signIn()}` },
        body: JSON.stringify({ locale }),
      });
      expect(answer.status, await answer.text()).toBe(200);
    };
    await speaks('zh-Hans');
    try {
      expect(await steps((await shop.released('TOP', 8)).id)).toEqual([[10, '生产', 0, true]]);
    } finally {
      await speaks('en');
    }
  });

  it('may make as much more as its bill says, unless a percentage is entered, also 0', async () => {
    await shop.activeBill({ ...BILL_OF_DESK, may_exceed_percent: 5 });
    const percentOf = async (product: string, others = {}) => Number((await shop.order((await shop.draft(product, 10, others)).id)).may_exceed_percent);
    expect(await percentOf('DESK')).toBe(5);
    expect(await percentOf('DESK', { may_exceed_percent: null })).toBe(5);
    expect(await percentOf('DESK', { may_exceed_percent: 0 })).toBe(0);
    expect(await percentOf('DESK', { may_exceed_percent: 2.5 })).toBe(2.5);
    const { id } = await shop.draft('TOP', 10);
    expect((await shop.order(id)).may_exceed_percent).toBe(0);
    expect(await shop.edit('erp_work_order', id, { may_exceed_percent: null })).toMatchObject({ ok: true });
    expect((await shop.order(id)).may_exceed_percent).toBe(0);
  });

  it('EX-04-04 without a bill, for a single job', async () => {
    await shop.activeBill(BILL_OF_DESK);
    const { id } = await shop.draft('DESK', 2, { bill: null, lines: [{ item: 'BOARD', base_quantity: 3, how_taken: 'by_hand' }, { item: 'LEG', base_quantity: 4, how_taken: 'when_reported' }] });
    expect(await shop.of(id, 'planned_quantity')).toEqual({ BOARD: 6, LEG: 8 });
    await shop.release(id);
    expect(await shop.of(id, 'required_quantity')).toEqual({ BOARD: 6, LEG: 8 });
  });

  it('EX-04-05 waste and whole pieces', async () => {
    await shop.activeBill(BILL_OF_DESK);
    const { id } = await shop.released('DESK', 7);
    expect(await shop.of(id, 'required_quantity')).toEqual({ TOP: 7, LEG: 28, SCREW: 118, GLUE: 0.35 });
  });

  it('EX-04-06 a bill that makes many', async () => {
    await shop.activeBill({ item: 'LEG', makes: 48, lines: [{ item: 'SCREW', quantity: 1, unit: UNITS.box }] });
    await shop.activeBill({ item: 'TOP', makes: 40, lines: [{ item: 'OIL', quantity: 1.25 }] });
    expect(await shop.of((await shop.released('LEG', 130)).id, 'required_quantity')).toEqual({ SCREW: 542 });
    expect(await shop.of((await shop.released('TOP', 7)).id, 'required_quantity')).toEqual({ OIL: 0.219 });
  });

  it('EX-04-07 not one thousandth too much', async () => {
    await shop.activeBill({ item: 'TOP', makes: 1, lines: [{ item: 'OIL', quantity: 0.07 }] });
    expect(await shop.of((await shop.released('TOP', 100)).id, 'required_quantity')).toEqual({ OIL: 7 });
  });

  it('EX-04-09 a new version, and an order of the old one', async () => {
    const first = await shop.activeBill(BILL_OF_DESK);
    const a = await shop.released('DESK', 10);
    const fiveLegs = { ...BILL_OF_DESK, lines: BILL_OF_DESK.lines.map((line) => (line.item === 'LEG' ? { ...line, quantity: 5 } : line)) };
    await shop.activeBill(fiveLegs);
    const b = await shop.released('DESK', 10);
    const c = await shop.released('DESK', 10, { bill: first });
    expect(await Promise.all([a, b, c].map(async ({ id }) => (await shop.of(id, 'required_quantity')).LEG))).toEqual([40, 50, 40]);
  });

  it('EX-04-25 names what is short, and is released all the same', async () => {
    await shop.activeBill(BILL_OF_DESK);
    await shop.holds({ TOP: 10, LEG: 20, SCREW: 1000 });
    const { id } = await shop.draft('DESK', 10);
    expect(await shop.tryRelease(id)).toMatchObject({ ok: true, data: { outcome: 'short', missing: 'LEG 20 (MAIN), GLUE 0.5 (MAIN)' } });
    expect(await shop.order(id)).toMatchObject({ status: 'released' });
  });

  it('two lines of one item share what is there, and an order without materials says so', async () => {
    await shop.holds({ LEG: 10 });
    const twice = await shop.draft('DESK', 2, { bill: null, lines: [{ item: 'LEG', base_quantity: 3 }, { item: 'LEG', base_quantity: 4 }] });
    expect(await shop.release(twice.id)).toMatchObject({ outcome: 'short', short: [{ line: 2, item: 'LEG', warehouse: 'MAIN', quantity: 4 }] });
    expect(await shop.release((await shop.draft('DESK', 2, { bill: null })).id)).toEqual({ outcome: 'no_materials' });
  });

  it('EX-04-34 the last operation is always reported', async () => {
    await shop.activeBill({ item: 'TOP', makes: 1, lines: [{ item: 'BOARD', quantity: 2 }], operations: [{ operation_number: 10, name: 'Read the drawing' }, { operation_number: 20, name: 'Saw' }] });
    await shop.holds({ BOARD: 10 });
    const { id } = await shop.released('TOP', 5);
    expect(await steps(id)).toEqual([[10, 'Read the drawing', 0, false], [20, 'Saw', 0, true]]);
    expect(await shop.operation(id, 20)).toMatchObject({ ready_quantity: 5, left_to_do_quantity: 5 });
    await shop.reports(id, 20, 5);
    expect(await shop.onHand()).toEqual({ 'TOP MAIN': 5 });
  });

  it('EX-04-51 painted again: the product itself only by hand', async () => {
    const painted = (how_taken: string) => ({ bill: null, lines: [{ item: 'DESK', base_quantity: 1, how_taken }, { item: 'OIL', base_quantity: 0.2, how_taken: 'when_reported' }] });
    expect(await shop.tryRelease((await shop.draft('DESK', 2, painted('by_hand'))).id)).toMatchObject({ ok: true });
    expect(await shop.tryRelease((await shop.draft('DESK', 2, painted('when_reported'))).id)).toMatchObject({
      ok: false, code: 'WORK_ORDER_NOT_READY', message: 'Line 1: DESK is the product itself, so it is issued by hand.',
    });
  });

  it('EX-04-52 two hundred materials, and one more', async () => {
    const [small, large] = [await shop.draft('DESK', 1, { bill: null }), await shop.draft('DESK', 1, { bill: null })];
    const material = (work_order: string, line_number: number) => ({
      work_order, line_number, item: shop.idOf('SCREW'), base_unit: UNITS.piece, base_quantity: 1, planned_quantity: 1, how_taken: 'when_reported', warehouse: shop.idOf('MAIN'),
    });
    for (const [{ id }, count] of [[small, 200], [large, 201]] as const) {
      await shop.stack.seed('erp_work_order_material', Array.from({ length: count }, (_, i) => material(id, i + 1)));
      await shop.write('erp_work_order', { id, last_line_number: count });
    }
    expect(await shop.tryRelease(small.id)).toMatchObject({ ok: true, data: { outcome: 'short', short: { length: 200 } } });
    expect(await shop.tryRelease(large.id)).toMatchObject({ ok: false, status: 409, code: 'WORK_ORDER_NOT_READY', message: expect.stringContaining('201') });
  });

  it('EX-04-68 what has batches is not taken when reported', async () => {
    await shop.activeBill(BILL_OF_DESK);
    const { id } = await shop.draft('DESK', 10);
    const glue = await shop.material(id, 'GLUE');
    expect(await shop.edit('erp_work_order_material', glue.id, { how_taken: 'when_reported' })).toMatchObject({ ok: true });
    expect(await shop.tryRelease(id)).toMatchObject({ ok: false, code: 'WORK_ORDER_NOT_READY', message: 'Line 4: GLUE is kept in batches, so it is issued by hand.' });
    expect(await shop.order(id)).toMatchObject({ status: 'draft', revision: 0 });
  });

  it('EX-04-86 what Release refuses, one fault at a time and several at once', async () => {
    await shop.activeBill(BILL_OF_DESK);
    const refusal = async (id: string) => {
      const { ok, code, message } = await shop.tryRelease(id);
      return [ok, code, message];
    };
    const late = await shop.draft('DESK', 10, { start_on: '2027-01-05', due_on: '2027-01-01' });
    expect(await refusal(late.id)).toEqual([false, 'WORK_ORDER_NOT_READY', 'It is due before it starts.']);

    const closed = await shop.draft('DESK', 10);
    await shop.write('erp_work_center', { id: await shop.workCenter('CHECK'), active: false });
    expect(await refusal(closed.id)).toEqual([false, 'WORK_ORDER_NOT_READY', expect.stringContaining('CHECK')]);
    await shop.write('erp_work_center', { id: await shop.workCenter('CHECK'), active: true });

    const silent = await shop.draft('DESK', 10);
    await shop.edit('erp_work_order_material', (await shop.material(silent.id, 'LEG')).id, { operation: (await shop.operation(silent.id, 10)).id });
    await shop.edit('erp_work_order_operation', (await shop.operation(silent.id, 10)).id, { reported: false });
    expect(await refusal(silent.id)).toEqual([false, 'WORK_ORDER_NOT_READY', expect.stringMatching(/^Line 2: 10 Assemble, which uses LEG, is not reported/)]);

    expect(await refusal((await shop.draft('DESK', 2.5)).id)).toEqual([false, 'WORK_ORDER_NOT_READY', '2.5 of DESK has more decimals than the 0 this item is kept in.']);
    const served = await shop.draft('DESK', 10);
    await shop.addMaterial(served.id, { item: 'ASSEMBLY', base_quantity: 1, how_taken: 'by_hand' });
    expect(await refusal(served.id)).toEqual([false, 'WORK_ORDER_NOT_READY', 'Line 5: ASSEMBLY is a service, and a service is never in stock.']);

    const several = await shop.draft('DESK', 2.5, { start_on: '2027-01-05', due_on: '2027-01-01' });
    expect((await refusal(several.id))[2]).toBe(`2.5 of DESK has more decimals than the 0 this item is kept in.\nIt is due before it starts.\n${several.number} is not released.`);
  });

  it('EX-04-87 the product with its own batch is repainted', async () => {
    const { id } = await shop.released('PAINT', 10, { bill: null, lines: [{ item: 'PAINT', base_quantity: 1 }] });
    expect(await shop.material(id, 'PAINT')).toMatchObject({ how_taken: 'by_hand', required_quantity: 10 });
  });

  it('a second press and a stranger are refused', async () => {
    await shop.activeBill(BILL_OF_DESK);
    const { id, number } = await shop.released('DESK', 1);
    expect(await shop.tryRelease(id)).toMatchObject({ ok: false, status: 409, code: 'WORK_ORDER_ALREADY_RELEASED', message: `${number} is already released.` });
    expect(await shop.tryRelease((await shop.draft('DESK', 1)).id, 'shopFloor')).toMatchObject({ ok: false });
  });
});
