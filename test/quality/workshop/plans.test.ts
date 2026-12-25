import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { refused } from '../../making/reports/floor';
import { openShop, type Shop } from './shop';

const done = { ok: true };
/** Refused where the record is saved. The platform answers that with a code of its own, and with the words of the rule. */
const refusedToSave = (message?: string) => ({ ok: false, status: 409, ...(message ? { message } : {}) });
/** As the examples write a bill: without materials there is nothing to put into stock. */
const STEPS = [
  { operation_number: 10, name: 'Cut', reported: false },
  { operation_number: 20, name: 'Pack', reported: true },
];

/** Rules 201, 210 and 211 of docs/stages/06-quality/design.md, as far as they are about the plan of an operation. */
describe('The inspection plan of an operation', () => {
  let shop: Shop;
  beforeAll(async () => {
    shop = await openShop();
  });
  afterAll(() => shop?.close());
  beforeEach(() => shop.empty());
  afterEach(async () => {
    await shop.addsUp();
    await shop.workAddsUp();
  });

  /** The plans of the examples stay, so this one goes when no operation and no item names it any more. */
  const POLISH = async () => {
    for (const { id } of await shop.rows('erp_inspection_plan', { name: 'POLISH' })) {
      for (const { id: item } of await shop.rows('erp_item', { inspect_when_made: id })) await shop.write('erp_item', { id: item, inspect_when_made: null });
      expect(await remove(id)).toMatchObject(done);
    }
    const { id } = await shop.plan({ name: 'POLISH', checks: [] });
    shop.know('POLISH', id);
    return id;
  };
  const active = (id: string, value: boolean) => shop.call('qualityManager', 'PATCH', `/data/erp_inspection_plan/${id}`, { active: value });
  const remove = (id: string) => shop.call('qualityManager', 'DELETE', `/data/erp_inspection_plan/${id}`);
  const activate = (id: string) => shop.press('erp_bill_of_materials', 'erp_activate_bill', id, 'production');
  const marks = async (object: string, where: Record<string, string>) =>
    (await shop.rows(object, where)).sort((a, b) => a.operation_number - b.operation_number).map(({ name, reported, plan }) => [name, reported, plan ?? null]);
  const billOf = (plan: string | null, others: Record<string, unknown> = {}) => ({
    item: 'DESK', makes: 1, lines: [{ item: 'LEG', quantity: 4 }], operations: [{ operation_number: 10, name: 'Assemble', plan }, { operation_number: 20, name: 'Pack' }], ...others,
  });

  it('EX-06-182: a draft order that was never released does not keep a plan active, and is not released with one that is inactive', async () => {
    const plan = await POLISH();
    const order = await shop.draft('DESK', 10, { bill: null, steps: STEPS });
    expect(await shop.inspects(order.id, 20, 'POLISH')).toMatchObject(done);
    expect(await active(plan, false)).toMatchObject(done);
    expect(await shop.tryRelease(order.id)).toMatchObject(
      refused('WORK_ORDER_NOT_READY', '20 Pack: the inspection plan POLISH is inactive. Choose another plan, or make it active first.'),
    );
    expect(await shop.order(order.id)).toMatchObject({ status: 'draft', revision: 0 });
    const inactive = 'The inspection plan POLISH is inactive. Choose another one, or make it active first.';
    expect(await shop.call('qualityManager', 'PATCH', `/data/erp_item/${shop.idOf('LEG')}`, { inspect_when_received: plan })).toMatchObject(refusedToSave(inactive));
    expect(await shop.call('qualityManager', 'PATCH', `/data/erp_item/${shop.idOf('LEG')}`, { inspect_when_made: plan })).toMatchObject(refusedToSave(inactive));
  });

  it('EX-06-175: on a reopened order an operation that was not reported gets no plan once a later one has processed pieces', async () => {
    const order = await shop.released('DESK', 10, { bill: null, steps: STEPS });
    await shop.did(order.id, 20, 5);
    await shop.reopen(order.id);
    const message = `20 Pack of ${order.number} has processed pieces, and 10 Cut before it is not reported. So it gets no inspection plan: it would have passed on none of them.`;
    expect(await shop.inspects(order.id, 10)).toMatchObject(refusedToSave(message));
    // A new one with a plan would stand in front of the same pieces.
    const sand = { work_order: order.id, operation_number: 15, name: 'Sand', plan: shop.idOf('LOOK') };
    expect(await shop.call('production', 'POST', '/data/erp_work_order_operation', sand)).toMatchObject(refusedToSave(message.replace('10 Cut before it', '15 Sand before it')));
    expect(await shop.inspects(order.id, 20)).toMatchObject(done);
    // Rule 115: another plan is no change that Release has to look at again.
    expect(Boolean((await shop.order(order.id)).changed_since_release)).toBe(false);
    await shop.release(order.id);
    expect(await marks('erp_work_order_operation', { work_order: order.id })).toEqual([['Cut', false, null], ['Pack', true, shop.idOf('LOOK')]]);
    expect(await shop.order(order.id)).toMatchObject({ made_quantity: 5, open_quantity: 5 });
  });

  it('on a reopened order an operation gets a plan as long as nothing behind it has processed pieces, and Release makes it a reported one', async () => {
    const order = await shop.released('DESK', 10, { bill: null, steps: STEPS });
    await shop.reopen(order.id);
    expect(await shop.inspects(order.id, 10)).toMatchObject(done);
    await shop.release(order.id);
    expect(await marks('erp_work_order_operation', { work_order: order.id })).toEqual([['Cut', true, shop.idOf('LOOK')], ['Pack', true, null]]);
    expect(await shop.progress(order.id, 20)).toEqual([0, 0, 0, 0, 10]);
  });

  it('a person sets only an active plan on an operation', async () => {
    const plan = await POLISH();
    await active(plan, false);
    const message = 'The inspection plan POLISH is inactive. Choose another one, or make it active first.';
    const bill = await shop.draftBill(billOf(null));
    expect(await shop.call('production', 'PATCH', `/data/erp_bill_of_materials_operation/${bill.operations[10]}`, { plan })).toMatchObject(refusedToSave(message));
    const next = { bill: bill.id, operation_number: 30, name: 'Polish', plan };
    expect(await shop.call('production', 'POST', '/data/erp_bill_of_materials_operation', next)).toMatchObject(refusedToSave(message));
    const order = await shop.draft('DESK', 10, { bill: null, steps: STEPS });
    expect(await shop.inspects(order.id, 10, 'POLISH')).toMatchObject(refusedToSave(message));
  });

  it('Activate makes an operation with a plan a reported one, and refuses a plan that is inactive, also of a version that was active before', async () => {
    const plan = await POLISH();
    const first = await shop.draftBill(billOf(plan));
    expect(await activate(first.id)).toMatchObject(done);
    expect(await marks('erp_bill_of_materials_operation', { bill: first.id })).toEqual([['Assemble', true, plan], ['Pack', true, null]]);
    // New Version takes the plan along.
    const second = await shop.good(shop.press('erp_bill_of_materials', 'erp_new_bill_version', first.id, 'production'));
    expect(await marks('erp_bill_of_materials_operation', { bill: second.id })).toEqual([['Assemble', true, plan], ['Pack', true, null]]);
    const [assemble] = await shop.rows('erp_bill_of_materials_operation', { bill: second.id, operation_number: 10 });
    await shop.good(shop.call('production', 'PATCH', `/data/erp_bill_of_materials_operation/${assemble.id}`, { plan: null }));
    expect(await activate(second.id)).toMatchObject(done);
    // The first is retired now, so nothing keeps the plan active.
    expect(await active(plan, false)).toMatchObject(done);
    const message = '10 Assemble: the inspection plan POLISH is inactive. Choose another plan, or make it active first.';
    expect(await activate(first.id)).toMatchObject(refused('BILL_NOT_ACTIVATED', message));
    await active(plan, true);
    expect(await activate(first.id)).toMatchObject(done);
  });

  it('a new order, Load Bill and Copy take the plan along, also one that is inactive by then', async () => {
    const plan = await POLISH();
    const bill = await shop.activeBill(billOf(plan));
    const [order, other] = [await shop.draft('DESK', 10, { bill }), await shop.draft('DESK', 10, { bill })];
    const along = [['Assemble', true, plan], ['Pack', true, null]];
    expect(await marks('erp_work_order_operation', { work_order: order.id })).toEqual(along);
    await shop.good(shop.inspects(order.id, 10, null));
    await shop.good(shop.tryLoadBill(order.id));
    expect(await marks('erp_work_order_operation', { work_order: order.id })).toEqual(along);
    await shop.write('erp_bill_of_materials', { id: bill, status: 'retired', active_key: null });
    expect(await active(plan, false)).toMatchObject(done);
    const copy = await shop.copy(other.id);
    expect(await marks('erp_work_order_operation', { work_order: copy.id })).toEqual(along);
    expect(await shop.tryRelease(copy.id)).toMatchObject(refused('WORK_ORDER_NOT_READY'));
  });

  it('a plan that a bill or a live order names stays active, and one that any of them names is not deleted', async () => {
    const plan = await POLISH();
    const bill = await shop.draftBill(billOf(plan));
    const bills = 'POLISH stays active, because operations of these bills of materials are inspected by it: DESK · 1. Take it off the drafts, and activate a new version without it for the others.';
    expect(await active(plan, false)).toMatchObject(refusedToSave(bills)); // a draft
    await shop.good(activate(bill.id));
    expect(await active(plan, false)).toMatchObject(refusedToSave(bills));

    const order = await shop.released('DESK', 10, { bill: null, steps: STEPS.map((step) => ({ ...step, plan })) });
    const orders = `POLISH stays active, because operations of these work orders are inspected by it: ${order.number}. Finish them first, or reopen them and take it off.`;
    expect(await active(plan, false)).toMatchObject(refusedToSave([bills, orders, 'POLISH stays as it is.'].join('\n')));
    await shop.write('erp_bill_of_materials', { id: bill.id, status: 'retired', active_key: null });
    expect(await active(plan, false)).toMatchObject(refusedToSave(orders));
    await shop.reopen(order.id); // still a live one
    expect(await active(plan, false)).toMatchObject(refusedToSave(orders));
    await shop.finish(order.id);

    const kept = [
      'POLISH is not deleted, because operations of these bills of materials name it: DESK · 1. Take it off the drafts. A version that was activated keeps it, so make the plan inactive instead.',
      `POLISH is not deleted, because operations of these work orders name it: ${order.number}. Make it inactive instead.`,
      'POLISH stays as it is.',
    ].join('\n');
    expect(await remove(plan)).toMatchObject(refusedToSave(kept));
    expect(await active(plan, false)).toMatchObject(done);
  });

  it('an item keeps the plan by which it is inspected when it is made', async () => {
    const plan = await POLISH();
    const made = (value: string | null) => shop.call('qualityManager', 'PATCH', `/data/erp_item/${shop.idOf('DESK')}`, { inspect_when_made: value });
    expect(await made(plan)).toMatchObject(done);
    expect(await active(plan, false)).toMatchObject(refusedToSave('POLISH stays active, because these items are inspected by it: DESK. Take it off them first.'));
    expect(await made(null)).toMatchObject(done);
    expect(await active(plan, false)).toMatchObject(done);
  });

  it('the quality manager sets the plan of an operation and nothing else of it', async () => {
    const bill = await shop.draftBill(billOf(null));
    const order = await shop.draft('DESK', 10, { bill: null, steps: STEPS });
    const { id: pack } = await shop.operation(order.id, 20);
    for (const path of [`erp_bill_of_materials_operation/${bill.operations[10]}`, `erp_work_order_operation/${pack}`]) {
      const save = (by: 'qualityManager' | 'inspector' | 'shopFloor', values: Record<string, unknown>) => shop.call(by, 'PATCH', `/data/${path}`, values);
      expect(await save('qualityManager', { plan: shop.idOf('LOOK') }), path).toMatchObject(done);
      expect((await save('qualityManager', { name: 'Mine' })).ok, path).toBe(false);
      for (const by of ['inspector', 'shopFloor'] as const) expect((await save(by, { plan: null })).ok, `${path} by ${by}`).toBe(false);
    }
    expect(await shop.operation(order.id, 20)).toMatchObject({ name: 'Pack', plan: shop.idOf('LOOK') });
  });
});
