import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { BILL_OF_DESK, FULL, openJobs, type Jobs } from './jobs';

/** Rule 107 and what goes with it: a reopened order, and what stays on it. */
describe('A released work order is reopened and changed', () => {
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

  it('EX-04-13 two more', async () => {
    await shop.holds(FULL);
    const { id } = await shop.released('DESK', 10);
    await shop.reports(id, 10, 6);
    expect(await shop.of(id, 'taken_quantity')).toEqual({ TOP: 6, LEG: 24, SCREW: 101, GLUE: 0 });
    await shop.reopen(id);
    expect(await shop.edit('erp_work_order', id, { quantity: 12 })).toMatchObject({ ok: true });
    await shop.release(id);
    expect(await shop.of(id, 'required_quantity')).toEqual({ TOP: 12, LEG: 48, SCREW: 202, GLUE: 0.6 });
    await shop.reports(id, 10, 6);
    expect(await shop.of(id, 'taken_quantity')).toEqual({ TOP: 12, LEG: 48, SCREW: 202, GLUE: 0 });
    expect(await shop.order(id)).toMatchObject({ revision: 2, to_make_quantity: 12 });
  });

  it('EX-04-14 fewer than were assembled', async () => {
    await shop.holds(FULL);
    const { id, number } = await shop.released('DESK', 10);
    await shop.reports(id, 10, 6);
    await shop.reopen(id);
    await shop.edit('erp_work_order', id, { quantity: 5 });
    expect(await shop.tryRelease(id)).toMatchObject(refused('WORK_ORDER_NOT_READY', expect.stringMatching(/10 Assemble.*6/)));
    expect(await shop.order(id)).toMatchObject({ order_number: number, status: 'draft', revision: 1 });
    await shop.edit('erp_work_order', id, { quantity: 6 });
    await shop.release(id);
    expect((await shop.operations(id)).map((step) => Number(step.left_to_do_quantity))).toEqual([0, 6]);
  });

  // EX-04-15 as far as this card goes. That an issue and a report are refused comes with the cards that post them.
  it('EX-04-15 a reopened order shows who holds it up, and nothing is ready until it is released again', async () => {
    const { id, number } = await shop.released('DESK', 10);
    await shop.reports(id, 10, 0);
    await shop.reopen(id);
    const [{ id: production }] = await shop.rows('sys_user', { email: 'production@example.com' });
    expect(await shop.order(id)).toMatchObject({ status: 'draft', reopened_by: production, reopened_at: expect.anything(), to_make_quantity: 10, open_quantity: 10 });
    expect((await shop.operations(id)).map((step) => Number(step.ready_quantity))).toEqual([0, 0]);
    expect(await shop.of(id, 'still_needed_quantity')).toEqual({ TOP: 10, LEG: 40, SCREW: 168, GLUE: 0.5 });
    expect(await shop.tryReopen(id)).toMatchObject(refused('WORK_ORDER_IS_DRAFT', `${number} is a draft already. Change it, then release it.`));
    await shop.release(id);
    expect(await shop.order(id)).toMatchObject({ reopened_by: null, reopened_at: null, revision: 2 });
  });

  it('EX-04-16 a finished order is reopened, and what is open is worked out again', async () => {
    await shop.holds(FULL);
    const { id } = await shop.released('DESK', 10);
    await shop.issues(id, 'GLUE', 0.5);
    await shop.reports(id, 10, 7);
    await shop.reports(id, 20, 7);
    await shop.finish(id);
    expect(await shop.order(id)).toMatchObject({ status: 'finished', made_quantity: 7, open_quantity: 0 });
    expect(await shop.material(id, 'LEG')).toMatchObject({ still_needed_quantity: 0, used_quantity: 28 });
    await shop.reopen(id);
    expect(await shop.order(id)).toMatchObject({ status: 'draft', finished_on: null, open_quantity: 3 });
    await shop.release(id);
    expect(await shop.order(id)).toMatchObject({ status: 'released', open_quantity: 3 });
    expect(await shop.material(id, 'LEG')).toMatchObject({ still_needed_quantity: 12 });
  });

  it('EX-04-67 the last operation stays while pieces are reported', async () => {
    await shop.holds(FULL);
    const first = await shop.released('DESK', 10);
    await shop.reports(first.id, 10, 10);
    await shop.reports(first.id, 20, 4);
    await shop.reopen(first.id);
    await expect(shop.create('production', 'erp_work_order_operation', { work_order: first.id, operation_number: 30, name: 'Pack' })).rejects.toThrow(/no operation comes after its last one, 20 Check/);
    const second = await shop.released('DESK', 10);
    await shop.reports(second.id, 10, 10);
    await shop.reopen(second.id);
    const check = await shop.operation(second.id, 20);
    expect(await shop.remove('erp_work_order_operation', check.id)).toMatchObject(kept('20 Check'));
    expect(await shop.edit('erp_work_order_operation', check.id, { operation_number: 5 })).toMatchObject(kept('20 Check'));
    expect(await shop.onHand()).toMatchObject({ 'DESK MAIN': 4 });
  });

  it('EX-04-68 how a material is taken stays once it was taken', async () => {
    await shop.holds(FULL);
    const { id } = await shop.released('DESK', 10);
    await shop.reports(id, 10, 6);
    await shop.reopen(id);
    const leg = await shop.material(id, 'LEG');
    expect(await shop.edit('erp_work_order_material', leg.id, { how_taken: 'by_hand' })).toMatchObject(kept('how it is taken stays'));
    expect(await shop.edit('erp_work_order_material', leg.id, { item: shop.idOf('TOP') })).toMatchObject(kept('has been released, so its item and its warehouse stay'));
    expect(await shop.remove('erp_work_order_material', leg.id)).toMatchObject(kept('is not deleted'));
  });

  it('EX-04-69 what documents name is not deleted, whatever became of them', async () => {
    await shop.holds(FULL);
    const { id } = await shop.released('DESK', 10);
    const issue = await shop.issues(id, 'GLUE', 0.5, 'draft');
    await shop.write('erp_material_issue', { id: issue.id, status: 'reversed' });
    const [{ id: person }] = await shop.rows('sys_user', { email: 'shopfloor@example.com' });
    const operation = (await shop.operation(id, 10)).id;
    await shop.seed('erp_production_report', { work_order: id, operation, status: 'draft', person, started_at: new Date().toISOString(), started_key: `${operation} ${person}` });
    await shop.reopen(id);
    expect(await shop.remove('erp_work_order_material', (await shop.material(id, 'GLUE')).id)).toMatchObject(kept('is not deleted, because GLUE'));
    expect(await shop.remove('erp_work_order_operation', operation)).toMatchObject(kept('10 Assemble'));
    expect(await shop.edit('erp_work_order_operation', operation, { reported: false })).toMatchObject(kept('stays one that is reported'));
    // A material that nothing names goes.
    expect(await shop.remove('erp_work_order_material', (await shop.material(id, 'TOP')).id)).toMatchObject({ ok: true });
  });

  it('115: an operation put before one that has worked has passed nothing on, so the order is not released', async () => {
    await shop.holds(FULL);
    const { id } = await shop.released('DESK', 10);
    await shop.reports(id, 10, 6);
    await shop.reports(id, 20, 6);
    await shop.reopen(id);
    const { id: paint } = await shop.create('production', 'erp_work_order_operation', { work_order: id, operation_number: 15, name: 'Paint', reported: true });
    expect(await shop.tryRelease(id)).toMatchObject(refused('WORK_ORDER_NOT_READY', '20 Check has already processed 6, and 15 Paint before it has passed on 0.'));
    expect(await shop.remove('erp_work_order_operation', paint)).toMatchObject({ ok: true });
    await shop.release(id);
  });

  it('the day of the last posting stays when the order is released again, and without one it is the day of the release', async () => {
    await shop.holds(FULL);
    const again = async (id: string) => {
      await shop.write('erp_work_order', { id, last_posted_on: '2026-01-05' });
      await shop.reopen(id);
      await shop.release(id);
      return String((await shop.order(id)).last_posted_on).slice(0, 10);
    };
    const idle = await shop.released('DESK', 10);
    const today = String((await shop.order(idle.id)).last_posted_on).slice(0, 10);
    expect(today).not.toBe('2026-01-05');
    expect(await again(idle.id)).toBe(today);
    const busy = await shop.released('DESK', 10);
    await shop.reports(busy.id, 10, 6);
    expect(await again(busy.id)).toBe('2026-01-05');
  });

  it('4 and 50: the base unit and the kind of an item stay once an order names it, and 11: so does an active warehouse of a live one', async () => {
    const { id, number } = await shop.draft('BOARD', 5, { lines: [{ item: 'OIL', base_quantity: 1 }] }); // neither is on a bill
    const change = (item: string, values: object) => shop.call('masterData', 'PATCH', `/data/erp_item/${shop.idOf(item)}`, values);
    for (const item of ['BOARD', 'OIL']) {
      expect(await change(item, { decimals: 4 })).toMatchObject(kept(`${item} is on a bill of materials or a work order, so its base unit`));
      expect(await change(item, { kind: 'service' })).toMatchObject(kept(`${item} is on a bill of materials or a work order, so it cannot change between stock and service`));
    }
    // An item from before there were services has no kind, and is stock.
    await shop.write('erp_item', { id: shop.idOf('OIL'), kind: null });
    expect(await change('OIL', { kind: 'stock' })).toMatchObject({ ok: true });

    const close = (warehouse: string) => shop.call('masterData', 'PATCH', `/data/erp_warehouse/${shop.idOf(warehouse)}`, { active: false });
    await shop.edit('erp_work_order_material', (await shop.material(id, 'OIL')).id, { warehouse: shop.idOf('SHOP') });
    await shop.release(id);
    for (const warehouse of ['MAIN', 'SHOP']) expect(await close(warehouse)).toMatchObject(kept(`${warehouse} cannot be made inactive, because something is still open for it on ${number}.`));
  });

  it('EX-04-73 a fifth leg is owed for the desks that are assembled', async () => {
    await shop.holds(FULL);
    const { id } = await shop.released('DESK', 10);
    await shop.reports(id, 10, 6);
    await shop.reopen(id);
    await shop.edit('erp_work_order_material', (await shop.material(id, 'LEG')).id, { base_quantity: 5 });
    await shop.release(id);
    expect(await shop.material(id, 'LEG')).toMatchObject({ required_quantity: 50, owed_quantity: 6 });
    await shop.reports(id, 10, 1);
    expect(await shop.material(id, 'LEG')).toMatchObject({ taken_quantity: 35, owed_quantity: 0 });
  });

  it('EX-04-84 another day, without reopening', async () => {
    await shop.holds(FULL);
    const { id } = await shop.released('DESK', 10, { start_on: '2026-12-24', due_on: '2026-12-29', note: 'For the fair' });
    await shop.reports(id, 10, 4);
    expect(await shop.tryDates(id, { due_on: '2027-01-02' })).toMatchObject({ ok: true });
    const day = (value: unknown) => String(value).slice(0, 10);
    const order = await shop.order(id);
    expect([day(order.start_on), day(order.due_on), order.note, order.revision, order.status]).toEqual(['2026-12-24', '2027-01-02', 'For the fair', 1, 'released']);
    expect((await shop.operations(id)).map((step) => day(step.due_on))).toEqual(['2027-01-02', '2027-01-02']);
    expect(await shop.tryDates(id, { due_on: '2026-12-23' })).toMatchObject(refused('DUE_BEFORE_START', 'The order cannot be due on 2026-12-23, because it starts on 2026-12-24.'));
    expect(await shop.tryDates(id, { start_on: null, due_on: null, note: null })).toMatchObject({ ok: true });
    expect(await shop.order(id)).toMatchObject({ start_on: null, due_on: null, note: null });
    await shop.reopen(id);
    expect(await shop.tryDates(id, { due_on: null })).toMatchObject(refused('WORK_ORDER_IS_DRAFT', expect.stringContaining('Change its dates there')));
  });

  it('EX-04-85 what was made inactive meanwhile', async () => {
    const { id } = await shop.released('DESK', 10);
    await shop.write('erp_item', { id: shop.idOf('GLUE'), active: false });
    await shop.write('erp_item', { id: shop.idOf('DESK'), active: false });
    try {
      await shop.reopen(id);
      await shop.release(id);
      await shop.write('erp_item', { id: shop.idOf('DESK'), active: true });
      expect(await shop.tryRelease((await shop.draft('DESK', 10)).id)).toMatchObject(refused('WORK_ORDER_NOT_READY', expect.stringContaining('GLUE')));
    } finally {
      for (const item of ['GLUE', 'DESK']) await shop.write('erp_item', { id: shop.idOf(item), active: true });
    }
  });

  it('EX-04-103 released again without a change, then for fewer than were assembled', async () => {
    await shop.holds(FULL);
    const { id } = await shop.released('DESK', 10);
    await shop.reports(id, 10, 11);
    await shop.reopen(id);
    await shop.release(id);
    await shop.reopen(id);
    await shop.edit('erp_work_order', id, { quantity: 9 });
    expect(await shop.tryRelease(id)).toMatchObject(refused('WORK_ORDER_NOT_READY', expect.stringMatching(/11.*9/)));
  });

  it('EX-04-105 the warehouse of a released material stays', async () => {
    const { id } = await shop.released('DESK', 10);
    await shop.reopen(id);
    expect(await shop.edit('erp_work_order_material', (await shop.material(id, 'LEG')).id, { warehouse: shop.idOf('SHOP') })).toMatchObject(kept('has been released, so its item and its warehouse stay'));
  });

  it('EX-04-113 a step added behind gets the mark, and the one before it keeps its own', async () => {
    await shop.activeBill({ item: 'TOP', makes: 1, lines: [{ item: 'BOARD', quantity: 2 }], operations: [{ operation_number: 10, name: 'Read the drawing' }, { operation_number: 20, name: 'Saw', reported: true }] });
    await shop.holds({ BOARD: 20 });
    const marks = async (id: string) => (await shop.operations(id)).map(({ name, reported, ready_quantity }) => [name, Boolean(reported), Number(ready_quantity)]);
    const withSand = async (without?: 'Saw') => {
      const { id } = await shop.released('TOP', 5);
      await shop.reopen(id);
      await shop.create('production', 'erp_work_order_operation', { work_order: id, operation_number: 30, name: 'Sand' });
      if (without) expect(await shop.edit('erp_work_order_operation', (await shop.operation(id, 20)).id, { reported: false })).toMatchObject({ ok: true });
      await shop.release(id);
      return id;
    };
    const first = await withSand();
    expect(await marks(first)).toEqual([['Read the drawing', false, 0], ['Saw', true, 5], ['Sand', true, 0]]);
    await shop.reports(first, 20, 5);
    await shop.reports(first, 30, 5);
    expect(await shop.onHand()).toEqual({ 'BOARD MAIN': 10, 'TOP MAIN': 5 });
    expect(await marks(await withSand('Saw'))).toEqual([['Read the drawing', false, 0], ['Saw', false, 0], ['Sand', true, 5]]);
  });

  it('EX-04-120 what is inactive is refused as it is entered, and not what was there', async () => {
    const { id } = await shop.released('DESK', 10);
    await shop.reopen(id);
    const check = await shop.workCenter('CHECK');
    await shop.write('erp_work_center', { id: check, active: false });
    await shop.write('erp_warehouse', { id: shop.idOf('SHOP'), active: false });
    try {
      expect(await shop.edit('erp_work_order', id, { product_warehouse: shop.idOf('SHOP') })).toMatchObject(kept('SHOP'));
      expect(await shop.edit('erp_work_order_operation', (await shop.operation(id, 10)).id, { work_center: check })).toMatchObject(kept('CHECK is inactive'));
      await shop.release(id);
    } finally {
      await shop.write('erp_work_center', { id: check, active: true });
      await shop.write('erp_warehouse', { id: shop.idOf('SHOP'), active: true });
    }
  });

  it('EX-04-121 one that was released is not deleted, and a draft is', async () => {
    const { id } = await shop.released('DESK', 10);
    await shop.reopen(id);
    expect(await shop.remove('erp_work_order', id)).toMatchObject(kept('has been released before, so it is not deleted'));
    expect(await shop.remove('erp_work_order', (await shop.draft('DESK', 10)).id)).toMatchObject({ ok: true });
  });

  it('EX-04-124 by hand from now on, until a document names it', async () => {
    await shop.holds(FULL);
    const { id } = await shop.released('DESK', 10);
    await shop.reopen(id);
    const leg = (await shop.material(id, 'LEG')).id;
    expect(await shop.edit('erp_work_order_material', leg, { how_taken: 'by_hand' })).toMatchObject({ ok: true });
    await shop.issues(id, 'LEG', 40, 'draft');
    await shop.release(id);
    await shop.issues(id, 'LEG', 40);
    await shop.reports(id, 10, 10);
    expect(await shop.onHand()).toMatchObject({ 'LEG MAIN': 960, 'TOP MAIN': 990, 'SCREW MAIN': 832 });
    expect(await shop.material(id, 'LEG')).toMatchObject({ still_needed_quantity: 0, taken_quantity: 0 });

    const other = await shop.released('DESK', 10);
    await shop.reopen(other.id);
    await shop.issues(other.id, 'LEG', 40, 'draft');
    expect(await shop.edit('erp_work_order_material', (await shop.material(other.id, 'LEG')).id, { how_taken: 'by_hand' })).toMatchObject(kept('so how it is taken stays'));
  });

  it('EX-04-107 the planned minutes follow the new quantity', async () => {
    const { id } = await shop.released('DESK', 10);
    await shop.reopen(id);
    await shop.edit('erp_work_order', id, { quantity: 12 });
    await shop.release(id);
    expect((await shop.operations(id)).map((step) => Number(step.planned_minutes))).toEqual([149, 36]);
  });
});
