import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { openConfirming, type Confirming } from './acts';

/** Rule 31 of docs/stages/02/design.md: what stays on an order that was confirmed, and what happens to a line that others name. */
describe('A reopened order', () => {
  let room: Confirming;
  beforeAll(async () => {
    room = await openConfirming();
  });
  afterAll(() => room?.close());
  beforeEach(() => room.empty());
  afterEach(async () => {
    await room.addsUp();
    await room.ordersAddUp();
  });
  const DESK = { item: 'DESK', quantity: 4 };
  const SIDES = [
    { side: 'sales', by: 'sales', party: 'customer', mine: 'NORTH', other: 'SOUTH', moved: 'erp_delivery', called: 'delivered' },
    { side: 'purchase', by: 'purchasing', party: 'supplier', mine: 'MILL', other: 'PAINTCO', moved: 'erp_purchase_receipt', called: 'received' },
  ] as const;
  const remove = (side: 'sales' | 'purchase', line: string) => room.call(side === 'sales' ? 'sales' : 'purchasing', 'DELETE', `/data/erp_${side}_order_line/${line}`);

  it.each(SIDES)('keeps its $party and currency, and item and warehouse of what was confirmed', async ({ side, by, party, mine, other }) => {
    const order = await room.draftOrder(side, { with: other, lines: [DESK] });
    const save = (values: Record<string, unknown>) => room.call(by, 'PATCH', `/data/erp_${side}_order/${order.id}`, values);
    const saveLine = (line: string, values: Record<string, unknown>) => room.call(by, 'PATCH', `/data/erp_${side}_order_line/${line}`, values);
    // Before the first Confirm all of it may change.
    expect(await save({ [party]: room.idOf(mine) })).toMatchObject({ ok: true });
    expect(await saveLine(order.lines[0], { item: room.idOf('OIL'), unit: null, price: 5, warehouse: room.idOf('SHOP') })).toMatchObject({ ok: true });
    await room.did(side, 'confirm', order);
    expect((await room.rows(`erp_${side}_order_line`, { id: order.lines[0] }))[0]).toMatchObject({ [party]: room.idOf(mine) });
    await room.did(side, 'reopen', order);
    for (const values of [{ [party]: room.idOf(other) }, { currency: 'EUR' }])
      expect(await save({ note: 'Later', ...values })).toMatchObject({ ok: false, status: 409, message: `${order.number} has been confirmed before, so its ${party} and its currency stay. Copy it for another ${party}.` });
    for (const values of [{ item: room.idOf('DESK') }, { warehouse: room.idOf('MAIN') }])
      expect(await saveLine(order.lines[0], { quantity: 7, ...values })).toMatchObject({ ok: false, status: 409, message: expect.stringMatching(`^Line 1 of ${order.number} has been confirmed, so its item and its warehouse stay\\.`) });
    // Saving the whole form names them as they are.
    const [head] = await room.rows(`erp_${side}_order`, { id: order.id });
    expect(await save({ [party]: head[party], currency: head.currency, warehouse: room.idOf('SHOP'), note: 'Later' })).toMatchObject({ ok: true });
    expect(await saveLine(order.lines[0], { item: room.idOf('OIL'), warehouse: room.idOf('SHOP'), quantity: 7 })).toMatchObject({ ok: true });
    // A line that is new since may still become another.
    const added = await room.addOrderLine(side, order.id, DESK);
    expect(await saveLine((added.data.record ?? added.data).id, { item: room.idOf('OIL'), unit: null, warehouse: room.idOf('SHOP') })).toMatchObject({ ok: true });
  });

  it.each(SIDES)('keeps a line that is named, also by a draft, and loses the others: $side', async ({ side, by, party, mine, moved, called }) => {
    const order = await room.confirmed(side, { with: mine, lines: [DESK, DESK] });
    await room.did(side, 'reopen', order);
    const document = await room.create(by, moved, { [party]: room.idOf(mine) });
    const goods = await room.create(by, `${moved}_line`, { [moved.slice(4)]: document.id, order_line: order.lines[0], quantity: 1 });
    const number = document[side === 'sales' ? 'delivery_number' : 'receipt_number'];
    expect(await remove(side, order.lines[0])).toMatchObject({ ok: false, status: 409, message: `Line 1 of ${order.number} is not deleted, because ${number} names it. Set its quantity to what has been ${called}, or to zero.` });
    expect(await remove(side, order.lines[1])).toMatchObject({ ok: true });
    expect(await room.call(by, 'DELETE', `/data/${moved}_line/${goods.id}`)).toMatchObject({ ok: true });
    expect(await remove(side, order.lines[0])).toMatchObject({ ok: true });
  });

  it('frees the stock of a line that is deleted, and purchase order lines that were for it stay without the link', async () => {
    await room.receive('MAIN', [{ item: 'DESK', quantity: 4 }]);
    const order = await room.confirmed('sales', { with: 'NORTH', lines: [DESK, { ...DESK, quantity: 1 }] });
    const lines = order.lines.map((sales_order_line) => ({ ...DESK, sales_order_line }));
    const [draft, confirmed] = [await room.draftOrder('purchase', { with: 'MILL', lines }), await room.confirmed('purchase', { with: 'MILL', lines })];
    const [before] = await room.rows('erp_purchase_order_line', { id: confirmed.lines[0] });
    expect(await room.free('DESK')).toBe(0);
    await room.did('sales', 'reopen', order);
    expect(await remove('sales', order.lines[0])).toMatchObject({ ok: true });
    expect(await room.free('DESK')).toBe(4);
    const links = async ({ lines: ids }: { lines: string[] }) => Promise.all(ids.map(async (id) => (await room.rows('erp_purchase_order_line', { id }))[0].sales_order_line));
    expect([await links(draft), await links(confirmed)]).toEqual([[null, order.lines[1]], [null, order.lines[1]]]);
    const { updated_at, updated_by, ...after } = (await room.rows('erp_purchase_order_line', { id: confirmed.lines[0] }))[0];
    expect(before).toMatchObject({ ...after, sales_order_line: order.lines[0] });
    expect(await room.head('purchase', confirmed)).toMatchObject({ status: 'confirmed', revision: 1 });
  });

  it('empties the links as well when a whole draft is deleted that was never confirmed', async () => {
    const order = await room.draftOrder('sales', { with: 'NORTH', lines: [DESK, DESK] });
    const purchase = await room.confirmed('purchase', { with: 'MILL', lines: order.lines.map((sales_order_line) => ({ ...DESK, sales_order_line })) });
    expect(await room.call('sales', 'DELETE', `/data/erp_sales_order/${order.id}`)).toMatchObject({ ok: true });
    expect(await room.rows('erp_sales_order_line', { sales_order: order.id })).toEqual([]);
    expect((await room.rows('erp_purchase_order_line', { purchase_order: purchase.id })).map((line) => line.sales_order_line)).toEqual([null, null]);
  });

  it('is not confirmed while a line of a purchase order is for a sales order line that is gone', async () => {
    const order = await room.draftOrder('sales', { with: 'NORTH', lines: [DESK] });
    const purchase = await room.draftOrder('purchase', { with: 'MILL', lines: [DESK, { ...DESK, sales_order_line: order.lines[0] }] });
    // As when it is deleted in the same instant as the purchase order line is saved: past the hook, nothing empties the link.
    const [driver] = room.stack.kernel.getService<any>('objectql').drivers.values();
    await driver.delete('erp_sales_order_line', order.lines[0]);
    expect(await room.act('purchase', 'confirm', purchase)).toMatchObject({
      ok: false, status: 409, message: 'Line 2: the sales order line or the material it was for has been deleted. Choose another one, or leave it empty.',
    });
  });
});
