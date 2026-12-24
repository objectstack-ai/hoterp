import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { day, UNITS } from '../../fixtures/stock-company';
import { openConfirming, type Confirming } from './acts';

/** Copy: rules 28 and 30 of docs/stages/02/design.md. */
describe('A copy of an order', () => {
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
  const SIDES = [
    { side: 'sales', with: 'NORTH', by: 'sales', party: 'customer', dates: ['wanted_on', 'promised_on'] },
    { side: 'purchase', with: 'MILL', by: 'purchasing', party: 'supplier', dates: ['expected_on'] },
  ] as const;
  const linesOf = async (side: 'sales' | 'purchase', id: string) =>
    (await room.rows(`erp_${side}_order_line`, { [`${side}_order`]: id })).sort((a, b) => a.line_number - b.line_number);
  const copyOf = async (side: 'sales' | 'purchase', order: { id: string }) => {
    const { data } = await room.did(side, 'copy', order);
    const copy = { ...(await room.head(side, data)), id: data.id as string } as Record<string, any> & { id: string };
    expect(data).toMatchObject({ order_number: copy.order_number });
    return copy;
  };

  it.each(SIDES)('is a draft of today with the lines above zero and their prices, and nothing that has happened: $side', async ({ side, with: whose, by, party, dates }) => {
    const past = Object.fromEntries(dates.map((field) => [field, day(-1)]));
    const texts = { note: 'Before noon', ...(side === 'sales' ? { customer_order_number: 'N-7', delivery_address: 'Gate 4', reserve_stock: 'by_hand' } : {}) };
    const order = await room.confirmed(side, {
      with: whose, order_date: day(-3), warehouse: room.idOf('SHOP'), currency: 'EUR', ...texts,
      lines: [
        { item: 'DESK', quantity: 2, price: 100, ...past },
        { item: 'SCREW', quantity: 3, unit: UNITS.box, price: 4.005, discount: 10, description: 'Long ones', ...past },
        { item: 'OIL', quantity: 1.5, price: 0 },
        { item: 'ASSEMBLY', quantity: 1, price: 20 },
      ],
    });
    await room.did(side, 'reopen', order);
    await room.edit(side, order.lines[0], { quantity: 0 });
    await room.did(side, 'confirm', order);
    await room.did(side, 'cancel', order);

    const copy = await copyOf(side, order);
    expect(copy).toMatchObject({
      status: 'draft', revision: 0, first_confirmed_at: null, delivered: 'nothing', [party]: room.idOf(whose), currency: 'EUR', warehouse: room.idOf('SHOP'), last_line_number: 3, ...texts,
    });
    expect(String(copy.order_date).slice(0, 10)).toBe(day());
    // 3 × 4.005 less 10 % is 10.8135.
    expect(Number(copy.total)).toBe(30.81);
    const lines = await linesOf(side, copy.id);
    expect(lines.map((line) => [line.line_number, room.codeOf(line.item), Number(line.quantity), line.unit, Number(line.price), Number(line.discount), Number(line.amount)])).toEqual([
      [1, 'SCREW', 3, UNITS.box, 4.005, 10, 10.81], [2, 'OIL', 1.5, UNITS.litre, 0, 0, 0], [3, 'ASSEMBLY', 1, 'HUR', 20, 0, 20],
    ]);
    expect(lines.map((line) => line.warehouse)).toEqual([room.idOf('MAIN'), room.idOf('MAIN'), null]);
    expect(lines[0]).toMatchObject({ description: 'Long ones', base_unit: UNITS.piece });
    for (const line of lines) {
      expect(line).toMatchObject({ confirmed: false, [party]: null, base_quantity: null, ...Object.fromEntries(dates.map((field) => [field, null])) });
      expect(['ordered', 'delivered', 'returned', 'to_replace', 'open'].map((name) => Number(line[`${name}_quantity`] ?? 0))).toEqual([0, 0, 0, 0, 0]);
    }
    // A line added to it gets the next number, and it can be confirmed.
    expect(await room.addOrderLine(side, copy.id, { item: 'DESK', quantity: 1 }, by)).toMatchObject({ ok: true });
    expect((await linesOf(side, copy.id)).map((line) => line.line_number)).toEqual([1, 2, 3, 4]);
    await room.did(side, 'confirm', copy);
  });

  it('names no sales order line, and takes a unit along that its item has lost', async () => {
    const bag = await room.create('masterData', 'erp_item_unit', { item: room.idOf('SCREW'), unit: 'XBG', base_units_per_unit: 50 });
    const wanted = await room.confirmed('sales', { with: 'NORTH', lines: [{ item: 'SCREW', quantity: 100 }] });
    const order = await room.confirmed('purchase', { with: 'MILL', lines: [{ item: 'SCREW', quantity: 2, unit: 'XBG', sales_order_line: wanted.lines[0] }] });
    expect(await room.call('masterData', 'DELETE', `/data/erp_item_unit/${bag.id}`)).toMatchObject({ ok: true });
    const copy = await copyOf('purchase', order);
    expect((await linesOf('purchase', copy.id))[0]).toMatchObject({ unit: 'XBG', sales_order_line: null });
    expect(await room.act('purchase', 'confirm', copy)).toMatchObject({ ok: false, code: 'UNIT_NOT_OF_ITEM' });
  });

  it('looks for a price where the order had none, and keeps the price it had', async () => {
    const lines = [{ item: 'DESK', quantity: 2, price: null }, { item: 'SCREW', quantity: 1, unit: UNITS.box, price: null }, { item: 'DESK', quantity: 1, price: 90 }, { item: 'OIL', quantity: 1, price: null }];
    const order = await room.draftOrder('sales', { with: 'NORTH', lines });
    for (const [item, price] of [['DESK', 120], ['SCREW', 0.02]] as const)
      await room.stack.seed('erp_sales_price', [{ item: room.idOf(item), unit: UNITS.piece, customer_key: '-', currency: 'USD', price, valid_from: day(-1) }]);
    const copy = await copyOf('sales', order);
    expect((await linesOf('sales', copy.id)).map((line) => line.price == null ? null : Number(line.price))).toEqual([120, 4, 90, null]);
    expect(Number(copy.total)).toBe(334);
  });

  it('is made of an order longer than Confirm takes', async () => {
    const order = await room.draftOrder('purchase', { with: 'MILL', lines: [] });
    await room.seedLines('purchase', order.id, Array.from({ length: 1001 }, () => ({ item: 'DESK', quantity: 1 })));
    const copy = await copyOf('purchase', order);
    expect((await linesOf('purchase', copy.id)).at(-1)).toMatchObject({ line_number: 1001 });
    expect(copy).toMatchObject({ last_line_number: 1001 });
  });
});
