import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import config from '../../../objectstack.config';
import type { Role } from '../../fixtures/stock-company';
import { openConfirming, type Confirming } from './acts';

/** Which order lines a delivery, a receipt, a purchase order, a purchase request and a work order offer, and by what they are found. */
describe('Picking the line of an order', () => {
  let room: Confirming;
  beforeAll(async () => {
    room = await openConfirming();
  });
  afterAll(() => room?.close());
  beforeEach(() => room.empty());
  afterEach(() => room.ordersAddUp());

  type Picked = 'erp_delivery_line.order_line' | 'erp_purchase_receipt_line.order_line' | 'erp_purchase_order_line.sales_order_line' | 'erp_purchase_request_line.sales_order_line' | 'erp_work_order.sales_order_line';
  const OPERATORS = { gt: '$gt', eq: '$eq' };
  /**
   * The order lines that the picker of a field asks for, by its own declaration. `record` holds what the declaration reads from the record that is entered, by its path. What
   * is not there is left out, as a picker does.
   */
  const offered = async (field: Picked, search = '', record: Record<string, string> = {}, by: Role = 'clerk') => {
    const [object, name] = field.split('.');
    const { reference, lookupFilters } = config.objects!.find((one) => one.name === object)!.fields[name] as Record<string, any>;
    const filters = lookupFilters.flatMap(({ field: of, operator, value, orEmpty }: any) => {
      const wanted = value?.$record ? record[value.$record] : value;
      if (wanted === undefined) return [];
      const holds = { [of]: { [OPERATORS[operator as keyof typeof OPERATORS]]: wanted } };
      return [orEmpty ? { $or: [holds, { [of]: { $null: true } }] } : holds];
    });
    const { ok, message, data } = await room.call(by, 'GET', `/data/${reference}?filter=${encodeURIComponent(JSON.stringify({ $and: filters }))}&search=${encodeURIComponent(search)}`);
    expect(ok, message).toBe(true);
    return data.records.map(({ id }: { id: string }) => id).sort();
  };
  const SIDES = [
    { side: 'sales', field: 'erp_delivery_line.order_line', path: 'delivery.customer', one: 'NORTH', other: 'SOUTH' },
    { side: 'purchase', field: 'erp_purchase_receipt_line.order_line', path: 'purchase_receipt.supplier', one: 'MILL', other: 'PAINTCO' },
  ] as const;

  it.each(SIDES)('a line is found by the number of its order, and by the code or the name of its item: $side', async ({ side, field, path, one, other }) => {
    const first = await room.confirmed(side, { with: one, lines: [{ item: 'DESK', quantity: 2 }, { item: 'OIL', quantity: 5 }] });
    const second = await room.confirmed(side, { with: other, lines: [{ item: 'DESK', quantity: 1 }] });
    const [{ name }] = await room.rows('erp_item', { code: 'OIL' });
    expect(await offered(field)).toEqual([...first.lines, ...second.lines].sort());
    expect(await offered(field, first.number)).toEqual([...first.lines].sort());
    expect(await offered(field, first.number.slice(-3))).toEqual([...first.lines].sort());
    expect(await offered(field, 'desk')).toEqual([first.lines[0], second.lines[0]].sort());
    expect(await offered(field, name)).toEqual([first.lines[1]]);
    expect(await offered(field, 'nothing like it')).toEqual([]);
    expect(await offered(field, 'desk', { [path]: room.idOf(other) })).toEqual(second.lines);
  });

  it.each(SIDES)('only a line with something open, of an order that is confirmed: $side', async ({ side, field, one }) => {
    const order = await room.draftOrder(side, { with: one, lines: [{ item: 'DESK', quantity: 2 }, { item: 'OIL', quantity: 5 }] });
    expect(await offered(field)).toEqual([]);
    await room.did(side, 'confirm', order);
    expect(await offered(field)).toEqual([...order.lines].sort());
    await room.did(side, 'reopen', order);
    expect(await offered(field)).toEqual([]);
    // Confirmed again without a change, as after one.
    await room.did(side, 'confirm', order);
    expect(await offered(field)).toEqual([...order.lines].sort());
    await room.did(side, 'close', order);
    expect(await offered(field)).toEqual([]);
    await room.did(side, 'reopen', order);
    expect(await offered(field)).toEqual([]);
    await room.did(side, 'confirm', order);
    expect(await offered(field)).toEqual([...order.lines].sort());
  });

  it.each(SIDES)('the next Confirm takes the line that was added and the new code of an item: $side', async ({ side, field, one }) => {
    const item = await room.create('masterData', 'erp_item', { code: `STOOL-${side}`, name: 'Stool', base_unit: 'H87', decimals: 0 });
    room.know('STOOL', item.id);
    const order = await room.confirmed(side, { with: one, lines: [{ item: 'STOOL', quantity: 2 }] });
    await room.did(side, 'reopen', order);
    const { data } = await room.addOrderLine(side, order.id, { item: 'DESK', quantity: 1 });
    expect(await room.call('masterData', 'PATCH', `/data/erp_item/${item.id}`, { code: `BAR-${side}` })).toMatchObject({ ok: true });
    await room.did(side, 'confirm', order);
    expect(await offered(field, `BAR-${side}`)).toEqual(order.lines);
    expect(await offered(field, `${order.number} desk`)).toEqual([data.id]);
  });

  it.each(SIDES)('a copy is found by its own number, once it is confirmed: $side', async ({ side, field, one }) => {
    const order = await room.confirmed(side, { with: one, lines: [{ item: 'DESK', quantity: 2 }] });
    const { data: copy } = await room.did(side, 'copy', order);
    const [line] = await room.rows(`erp_${side}_order_line`, { [`${side}_order`]: copy.id });
    expect(line).toMatchObject({ search_text: null, reopened: false });
    expect(await offered(field)).toEqual(order.lines);
    await room.did(side, 'confirm', copy);
    expect(await offered(field, copy.order_number)).toEqual([line.id]);
    expect(await offered(field, order.number)).toEqual(order.lines);
  });

  it('a purchase order is offered the lines of its own item', async () => {
    const wanted = await room.confirmed('sales', { with: 'NORTH', lines: [{ item: 'DESK', quantity: 2 }, { item: 'OIL', quantity: 5 }] });
    const field = 'erp_purchase_order_line.sales_order_line';
    expect(await offered(field, '', { item: room.idOf('OIL') }, 'purchasing')).toEqual([wanted.lines[1]]);
    expect(await offered(field, wanted.number, {}, 'purchasing')).toEqual([...wanted.lines].sort());
  });

  it('a purchase request is offered every line, because what is needed may have no item yet', async () => {
    const wanted = await room.confirmed('sales', { with: 'NORTH', lines: [{ item: 'DESK', quantity: 2 }, { item: 'OIL', quantity: 5 }] });
    const field = 'erp_purchase_request_line.sales_order_line';
    expect(await offered(field, wanted.number, {}, 'sales')).toEqual([...wanted.lines].sort());
    await room.did('sales', 'reopen', wanted);
    expect(await offered(field, wanted.number, {}, 'sales')).toEqual([]);
  });

  it('a work order is offered the lines of confirmed orders, and none of a reopened one', async () => {
    const wanted = await room.confirmed('sales', { with: 'NORTH', lines: [{ item: 'DESK', quantity: 2 }] });
    const field = 'erp_work_order.sales_order_line';
    expect(await offered(field, wanted.number, {}, 'production')).toEqual(wanted.lines);
    await room.did('sales', 'reopen', wanted);
    expect(await offered(field, wanted.number, {}, 'production')).toEqual([]);
  });

  // With 100 lines Reopen takes 5 seconds instead of one when the hook that judges what a person writes on a line looks at each of them.
  it.each(SIDES)('Reopen does not judge its lines like those that a person writes: $side', async ({ side, one }) => {
    const order = await room.confirmed(side, { with: one, lines: [{ item: 'DESK', quantity: 2 }, { item: 'OIL', quantity: 5 }] });
    // The hook asks for the item of the line by itself. The platform reads items too, but as a list.
    const asked = vi.spyOn(room.stack.kernel.getService<any>('objectql'), 'findOne');
    try {
      await room.did(side, 'reopen', order);
      expect(asked.mock.calls.filter(([object]) => object === 'erp_item')).toEqual([]);
    } finally {
      asked.mockRestore();
    }
  });
});
