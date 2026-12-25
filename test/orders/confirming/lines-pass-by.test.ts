import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import config from '../../fixtures/config';
import { PurchaseOrder } from '../../../src/objects/purchase-order.object';
import { SalesOrder } from '../../../src/objects/sales-order.object';
import { openOrderroom } from '../orderroom';

const GUARDS = ['erp_sales_order_of_draft', 'erp_purchase_order_of_draft'];

/** What a line writes to its order starts no hook of the order: with one for each line, a hundred lines took seconds longer (#144). What a person saves does. */
describe('The hook of an order', () => {
  let room: Awaited<ReturnType<typeof openOrderroom>>;
  beforeAll(async () => {
    // In place of what it does, the hook refuses every update, so that nobody can miss that it ran.
    const ran = "if (ctx.event === 'beforeUpdate') throw { code: 'ORDER_JUST_CHANGED', params: { document: 'THE-HOOK-RAN' } };";
    const hooks = config.hooks!.map((hook) => (GUARDS.includes(hook.name) ? { ...hook, body: { ...hook.body, source: ran } } : hook));
    expect(hooks.filter(({ name }) => GUARDS.includes(name))).toHaveLength(2);
    room = await openOrderroom({ ...config, hooks } as typeof config);
    room.know('TERMS', (await room.create('accountsManager', 'erp_payment_terms', { name: '30 days', days: 30 })).id);
    room.know('DOCK', (await room.create('masterData', 'erp_customer_address', { customer: room.idOf('NORTH'), name: 'Dock', address: { street: 'Mill Road 1' } })).id);
  });
  afterAll(() => room?.close());

  const SIDES = [
    {
      side: 'sales', object: SalesOrder, by: 'sales', with: 'NORTH', head: { delivery_address: 'Dock 1' },
      links: { customer: 'SOUTH', customer_address: 'DOCK', warehouse: 'SHOP', payment_terms: 'TERMS' },
      values: { note: 'Ring twice', order_date: '2026-01-05', currency: 'EUR', customer_order_number: 'PO-7', delivery_address: 'Dock 9', reserve_stock: 'by_hand', deposit_percent: 20 },
    },
    { side: 'purchase', object: PurchaseOrder, by: 'purchasing', with: 'MILL', head: {}, links: { supplier: 'PAINTCO', warehouse: 'SHOP', payment_terms: 'TERMS' }, values: { note: 'Ring twice', order_date: '2026-01-05', currency: 'EUR' } },
  ] as const;

  it.each(SIDES)('runs for no line that is added, changed or deleted: $side', async ({ side, by, with: party, head }) => {
    const { id, lines: [first, second] } = await room.draftOrder(side, { with: party, ...head, lines: [{ item: 'DESK', quantity: 1 }, { item: 'DESK', quantity: 2 }] });
    const line = (which: string) => `/data/erp_${side}_order_line/${which}`;
    expect(await room.call(by, 'PATCH', line(first), { quantity: 5 })).toMatchObject({ ok: true });
    expect(await room.call(by, 'PATCH', line(first), { description: 'The same total' })).toMatchObject({ ok: true });
    expect(await room.call(by, 'DELETE', line(second))).toMatchObject({ ok: true });
    expect((await room.rows(`erp_${side}_order`, { id }))[0]).toMatchObject({ total: 50, last_line_number: 2, held_by_line: null });
    // What only holds the order is not kept, so the history tells of two lines added and the total written four times.
    const changes = await room.rows('sys_audit_log', { record_id: id, action: 'update' });
    expect(changes.flatMap(({ new_value }) => Object.keys(JSON.parse(new_value))).sort()).toEqual([...Array(2).fill('last_line_number'), ...Array(4).fill('total')]);
  });

  it.each(SIDES)('runs for whatever a person saves on the order, whatever comes with it: $side', async ({ side, object, by, with: party, head, links, values }) => {
    const { id } = await room.draftOrder(side, { with: party, ...head, lines: [{ item: 'DESK', quantity: 1 }] });
    const [stored] = await room.rows(`erp_${side}_order`, { id });
    const others = { ...values, ...Object.fromEntries(Object.entries(links).map(([field, code]) => [field, room.idOf(code)])) };
    // A field that is added to the order has to be added here.
    const entered = Object.entries(object.fields).filter(([, field]) => !field.readonly && !field.hidden && !['formula', 'autonumber'].includes(field.type));
    expect(Object.keys(others).sort()).toEqual(entered.map(([field]) => field).sort());
    for (const [field, value] of Object.entries(others))
      // Also a save that changes nothing: the order may be another one by the time it is written. What a line writes is read-only, so sending it along does not make it a write of a line.
      for (const saved of [value, stored[field] ?? null])
        for (const along of [{}, { total: 7, total_with_tax: 7, last_line_number: 9, held_by_line: true }, { updated_at: '2020-01-01T00:00:00Z' }])
          expect(await room.call(by, 'PATCH', `/data/erp_${side}_order/${id}`, { [field]: saved, ...along }), `${field} ${JSON.stringify({ saved, along })}`).toMatchObject({ ok: false, message: expect.stringContaining('THE-HOOK-RAN') });
    // Nor does it on the ways that take many records.
    const sent = { note: 'Ring twice', total: 7, total_with_tax: 7, last_line_number: 9, held_by_line: true };
    for (const [path, body] of [
      ['/batch', { atomic: true, operations: [{ object: `erp_${side}_order`, action: 'update', id, data: sent }] }],
      [`/data/erp_${side}_order/updateMany`, { records: [{ id, data: sent }] }],
      [`/data/erp_${side}_order/import`, { format: 'json', writeMode: 'update', matchFields: ['id'], rows: [{ id, ...sent }] }],
    ] as const) {
      expect((await room.call(by, 'POST', path, body)).status, path).toBeLessThan(500);
      expect((await room.rows(`erp_${side}_order`, { id }))[0].note ?? null, path).toBeNull();
    }
  });
});
