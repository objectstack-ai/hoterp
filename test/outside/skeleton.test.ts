import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import config from '../fixtures/config';
import type { Role } from '../fixtures/stock-company';
import { openShop } from './shop';

/** What stands before ordering, sending and receiving are written: the lists, and the numbers and links that nobody types. */
describe('Outside work before its later cards', () => {
  let room: Awaited<ReturnType<typeof openShop>>;
  beforeAll(async () => {
    room = await openShop();
  });
  afterAll(() => room?.close());
  beforeEach(async () => {
    await room.empty();
    await room.ready();
  });
  const engine = () => room.stack.kernel.getService<any>('objectql');
  const write = (object: string, values: Record<string, unknown>) => engine().update(object, values, { context: { isSystem: true } });
  const listViews = config.views!.find((view) => 'outside_to_order' in (view.listViews ?? {}))!.listViews as Record<string, { filter: { field: string; operator: string; value?: unknown }[] }>;
  const SAYS: Record<string, string> = { equals: '$eq', greater_than: '$gt' };
  /** What a list of the menu shows to somebody, by operation number. */
  const shows = async (view: string, by: Role) => {
    const conditions = listViews[view].filter.map(({ field, operator, value }) => {
      if (operator === 'is_null' || operator === 'is_not_null') return { [field]: { $null: operator === 'is_null' } };
      return { [field]: { [SAYS[operator]]: value } };
    });
    const answer = await room.call(by, 'POST', '/data/erp_work_order_operation/query', { where: { $and: conditions } });
    expect(answer, `${view} ${by}: ${answer.message}`).toMatchObject({ ok: true });
    return answer.data.records.map((row: Record<string, unknown>) => row.operation_number).sort();
  };

  it('the four lists show outside operations of released orders only, and To Do shows none of them', async () => {
    const { id } = await room.usualOrder();
    const draft = await room.draftWorkOrder({ product: 'FRAME', quantity: 5 });
    expect((await room.operation(draft.id, 20)).released).toBeFalsy();
    for (const by of ['production', 'purchasing'] as const) {
      expect(await shows('outside_to_order', by), by).toEqual([20]);
      expect(await shows('outside_to_send', by), by).toEqual([20]);
      expect(await shows('outside_at_supplier', by), by).toEqual([]);
      expect(await shows('outside_not_needed', by), by).toEqual([]);
    }
    expect(await shows('to_do', 'production')).toEqual([10]);
    // 12 sent and 20 on order, and then nothing left to do: what follows from it is worked out in test/outside/numbers.test.ts, and written here beneath the app.
    const { id: coat } = await room.operation(id, 20);
    await write('erp_work_order_operation', { id: coat, sent_quantity: 12, on_order_quantity: 20, at_supplier_quantity: 12, to_order_quantity: 0, to_send_quantity: 0, something_to_send: false });
    for (const [view, shown] of [['outside_to_order', []], ['outside_to_send', []], ['outside_at_supplier', [20]], ['outside_not_needed', []]] as const) expect(await shows(view, 'purchasing'), view).toEqual(shown);
    await write('erp_work_order_operation', { id: coat, not_needed_quantity: 20 });
    expect(await shows('outside_not_needed', 'purchasing')).toEqual([20]);
  });

  // docs/stages/05/design.md, *Objects*: they are written by everything that writes *ready*, *left to do* or *still needed*, and nobody touches the operation itself.
  it('a report of another operation writes what is to be ordered and sent, and so do Reopen and Release', async () => {
    const { id } = await room.usualOrder(20, 0);
    const kept = async () => {
      const { to_order_quantity, to_send_quantity, something_to_send } = await room.operation(id, 20);
      return [Number(to_order_quantity), Number(to_send_quantity), something_to_send];
    };
    // HANGER is by hand and still needed, so there is something to send before a piece is welded.
    expect(await kept()).toEqual([20, 0, true]);
    await room.good(room.report(id, 10, 12));
    expect(await kept()).toEqual([20, 12, true]);
    await room.good(room.reopen(id));
    expect(await kept()).toEqual([0, 0, false]);
    await room.good(room.call('production', 'PATCH', `/data/erp_work_order/${id}`, { quantity: 15 }));
    await room.good(room.release(id));
    expect(await kept()).toEqual([15, 12, true]);
    await room.workAddsUp();
  });

  it('an issue that hands everything out writes that nothing is to be sent any more, and its reversal that something is', async () => {
    const { id } = await room.usualOrder(20, 0);
    const something = async () => { await room.workAddsUp(); return (await room.operation(id, 20)).something_to_send; };
    expect(await something()).toBe(true);
    await room.good(room.press('erp_work_order', 'erp_issue_materials', id, 'clerk'));
    const [issue] = await room.rows('erp_material_issue', { work_order: id });
    await room.good(room.press('erp_material_issue', 'erp_post_material_issue', issue.id, 'clerk'));
    expect(await something()).toBe(false);
    await room.good(room.press('erp_material_issue', 'erp_reverse_material_issue', issue.id, 'manager'));
    expect(await something()).toBe(true);
  });

  it('EX-05-96 b the quantity of an order that was never released says what is not needed of its purchase orders', async () => {
    const { id } = await room.draftWorkOrder({ product: 'FRAME', quantity: 20 });
    await write('erp_work_order_operation', { id: (await room.operation(id, 20)).id, on_order_quantity: 20 });
    const saved = async (quantity: number) => {
      await room.good(room.call('production', 'PATCH', `/data/erp_work_order/${id}`, { quantity }));
      return Number((await room.operation(id, 20)).not_needed_quantity);
    };
    expect([await saved(15), await saved(25)]).toEqual([5, 0]);
  });

  it('nobody writes what is on order and what was sent, nor what a receipt has reported', async () => {
    const { id } = await room.draftWorkOrder({ product: 'FRAME', quantity: 20 });
    const { id: coat } = await room.operation(id, 20);
    const mine = { on_order_quantity: 9, sent_quantity: 9 };
    await room.call('production', 'PATCH', `/data/erp_work_order_operation/${coat}`, mine);
    const kept = await room.operation(id, 20);
    expect([Number(kept.on_order_quantity ?? 0), Number(kept.sent_quantity ?? 0)]).toEqual([0, 0]);
    const made = await room.call('production', 'POST', '/data/erp_work_order_operation', { work_order: id, operation_number: 40, name: 'Polish', ...mine });
    if (made.ok) expect(Number((await room.operation(id, 40)).sent_quantity ?? 0)).toBe(0);

    const order = await room.usualOrder();
    const [report] = await room.rows('erp_production_report', { work_order: order.id });
    // Weld brings nothing into a warehouse, so its report names none.
    expect(report).toMatchObject({ receipt_line: null, product_warehouse: null });
  });

  // Each goes when its card writes the text that refuses it: 8 the issue, 9 the receipt line and the receipt of a line that names an operation.
  it('nobody enters what nothing checks yet: an operation or pieces on an issue, scrap and a batch number on a receipt line, a receipt of outside work', async () => {
    const { id: work_order } = await room.usualOrder();
    const { id: work_order_operation } = await room.operation(work_order, 20);
    const refuses = async (by: Role, method: string, path: string, values: Record<string, unknown>) =>
      expect(await room.call(by, method, `/data/${path}`, values), JSON.stringify(values)).toMatchObject({ ok: false, status: 409, message: expect.stringContaining('This is not built yet.') });

    const order = await room.create('purchasing', 'erp_purchase_order', { supplier: room.idOf('Bright Coating'), currency: 'USD' });
    const line = { purchase_order: order.id, item: room.idOf('HANGER'), quantity: 4, price: 1, warehouse: room.idOf('MAIN') };
    const { id: order_line } = await room.create('purchasing', 'erp_purchase_order_line', { ...line, scrapped_is_paid: false });
    const { id: coating } = await room.create('purchasing', 'erp_purchase_order_line', { ...line, item: room.idOf('COATING'), work_order_operation });
    await room.good(room.press('erp_purchase_order', 'erp_confirm_purchase_order', order.id, 'purchasing'));

    const issue = { work_order, warehouse: room.idOf('MAIN') };
    for (const values of [{ work_order_operation }, { pieces_quantity: 12 }]) await refuses('clerk', 'POST', 'erp_material_issue', { ...issue, ...values });
    const { id: issued } = await room.create('clerk', 'erp_material_issue', { ...issue, pieces_quantity: 0 });
    await refuses('clerk', 'PATCH', `erp_material_issue/${issued}`, { work_order_operation });

    const receipt = await room.create('clerk', 'erp_purchase_receipt', { supplier: room.idOf('Bright Coating'), warehouse: room.idOf('MAIN') });
    const received = { purchase_receipt: receipt.id, order_line, quantity: 4 };
    for (const values of [{ scrapped_quantity: 1 }, { scrap_reason: 'other' }, { batch_number: 'D-7' }, { report_anyway: true }]) await refuses('clerk', 'POST', 'erp_purchase_receipt_line', { ...received, ...values });
    await room.create('clerk', 'erp_purchase_receipt_line', { ...received, scrapped_quantity: 0, report_anyway: false });
    await room.good(room.press('erp_purchase_receipt', 'erp_post_receipt', receipt.id, 'clerk'));

    const of_work = await room.create('clerk', 'erp_purchase_receipt', { supplier: room.idOf('Bright Coating'), warehouse: room.idOf('MAIN') });
    await room.create('clerk', 'erp_purchase_receipt_line', { purchase_receipt: of_work.id, order_line: coating, quantity: 4 });
    expect(await room.press('erp_purchase_receipt', 'erp_post_receipt', of_work.id, 'clerk')).toMatchObject({ ok: false, code: 'NOT_BUILT_YET' });
  });

  // docs/stages/05/design.md, *Who may do what*
  it('Production reads the suppliers and the receipts of outside work, and changes neither', async () => {
    for (const object of ['erp_supplier', 'erp_purchase_receipt', 'erp_purchase_receipt_line']) expect(await room.call('production', 'GET', `/data/${object}`), object).toMatchObject({ ok: true });
    expect(await room.call('production', 'PATCH', `/data/erp_supplier/${room.idOf('Oak Works')}`, { name: 'Mine' })).toMatchObject({ ok: false, status: 403 });
  });
});
