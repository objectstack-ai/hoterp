import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import config from '../../fixtures/config';
import { openOrderroom } from '../orderroom';

const GUARDS = ['erp_sales_order_of_draft', 'erp_purchase_order_of_draft'];

/** What a line writes to its order starts no hook of the order: with one for each line, a hundred lines took four seconds longer (#144). What a person changes does. */
describe('The hook of an order', () => {
  let room: Awaited<ReturnType<typeof openOrderroom>>;
  beforeAll(async () => {
    // In place of what it does, the hook refuses every update, so that nobody can miss that it ran.
    const ran = "if (ctx.event === 'beforeUpdate') throw { code: 'ORDER_JUST_CHANGED', params: { document: 'THE-HOOK-RAN' } };";
    const hooks = config.hooks!.map((hook) => (GUARDS.includes(hook.name) ? { ...hook, body: { ...hook.body, source: ran } } : hook));
    expect(hooks.filter(({ name }) => GUARDS.includes(name))).toHaveLength(2);
    room = await openOrderroom({ ...config, hooks } as typeof config);
  });
  afterAll(() => room?.close());

  const SIDES = [
    { side: 'sales', by: 'sales', with: 'NORTH', head: { delivery_address: 'Dock 1' }, changes: { customer: 'SOUTH' }, texts: { customer_order_number: 'PO-7', delivery_address: 'Dock 9' } },
    { side: 'purchase', by: 'purchasing', with: 'MILL', head: {}, changes: { supplier: 'PAINTCO' }, texts: {} },
  ] as const;

  it.each(SIDES)('runs for no line that is added, changed or deleted: $side', async ({ side, by, with: party, head }) => {
    const { id, lines: [first, second] } = await room.draftOrder(side, { with: party, ...head, lines: [{ item: 'DESK', quantity: 1 }, { item: 'DESK', quantity: 2 }] });
    const line = (which: string) => `/data/erp_${side}_order_line/${which}`;
    expect(await room.call(by, 'PATCH', line(first), { quantity: 5 })).toMatchObject({ ok: true });
    expect(await room.call(by, 'PATCH', line(first), { description: 'The same total' })).toMatchObject({ ok: true });
    expect(await room.call(by, 'DELETE', line(second))).toMatchObject({ ok: true });
    expect((await room.rows(`erp_${side}_order`, { id }))[0]).toMatchObject({ total: 50, last_line_number: 2 });
  });

  it.each(SIDES)('runs for whatever a person changes on the order, whatever comes with it: $side', async ({ side, by, with: party, head, changes, texts }) => {
    const { id } = await room.draftOrder(side, { with: party, ...head, lines: [{ item: 'DESK', quantity: 1 }] });
    const others = Object.fromEntries(Object.entries(changes).map(([field, code]) => [field, room.idOf(code)]));
    for (const [field, value] of Object.entries({ note: 'Ring twice', order_date: '2026-01-05', currency: 'EUR', warehouse: room.idOf('SHOP'), ...others, ...texts }))
      // The total and the last number are read-only, so sending them along does not make it a write of a line.
      for (const along of [{}, { total: 7, last_line_number: 9 }, { updated_at: '2020-01-01T00:00:00Z' }])
        expect(await room.call(by, 'PATCH', `/data/erp_${side}_order/${id}`, { [field]: value, ...along }), `${field} ${JSON.stringify(along)}`).toMatchObject({ ok: false, message: expect.stringContaining('THE-HOOK-RAN') });
  });
});
