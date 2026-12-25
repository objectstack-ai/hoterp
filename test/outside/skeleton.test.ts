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
    const { id: coat } = await room.operation(id, 20);
    await write('erp_work_order_operation', { id: coat, sent_quantity: 12, on_order_quantity: 20 });
    expect(await shows('outside_at_supplier', 'purchasing')).toEqual([20]);
    await write('erp_work_order_operation', { id: coat, left_to_do_quantity: 0 });
    expect(await shows('outside_not_needed', 'purchasing')).toEqual([20]);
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

  // docs/stages/05/design.md, *Who may do what*
  it('Production reads the suppliers and the receipts of outside work, and changes neither', async () => {
    for (const object of ['erp_supplier', 'erp_purchase_receipt', 'erp_purchase_receipt_line']) expect(await room.call('production', 'GET', `/data/${object}`), object).toMatchObject({ ok: true });
    expect(await room.call('production', 'PATCH', `/data/erp_supplier/${room.idOf('Oak Works')}`, { name: 'Mine' })).toMatchObject({ ok: false, status: 403 });
  });
});
