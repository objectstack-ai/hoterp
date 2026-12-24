import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { day, UNITS } from '../fixtures/stock-company';
import { openOrderroom } from './orderroom';

/** What stands before any rule of stage 2 is written: drafts and their numbers, locked states, and the lock row of what is kept in batches. */
describe('Orders, receipts and deliveries', () => {
  let room: Awaited<ReturnType<typeof openOrderroom>>;
  beforeAll(async () => {
    room = await openOrderroom();
  });
  afterAll(() => room?.close());
  beforeEach(() => room.empty());
  afterEach(async () => {
    await room.addsUp();
    await room.ordersAddUp();
  });
  const seed = async (object: string, values: Record<string, unknown>) => (await room.stack.seed(object, [values]))[0] as Record<string, any>;
  /** What Confirm writes to a line. */
  const asConfirmed = (object: string, values: Record<string, unknown>) => room.stack.kernel.getService<any>('objectql').update(object, values, { context: { isSystem: true } });
  /** As an action of a later card leaves an order behind. */
  const orderIn = async (status: string, first_confirmed_at: string | null = null) =>
    (await seed('erp_sales_order', { customer: room.idOf('NORTH'), currency: 'USD', status, first_confirmed_at })).id as string;

  it('numbers lines in the order they are saved, and never gives a number twice', async () => {
    const order = await room.draftOrder('sales', { with: 'NORTH', lines: [{ item: 'DESK', quantity: 2 }, { item: 'SCREW', quantity: 1, unit: UNITS.box }] });
    expect(order.number).toMatch(/^SO-\d{6}$/);
    expect((await room.call('sales', 'DELETE', `/data/erp_sales_order_line/${order.lines[1]}`)).ok).toBe(true);
    await room.addOrderLine('sales', order.id, { item: 'OIL', quantity: 1.5 });
    const lines = (await room.rows('erp_sales_order_line', { sales_order: order.id })).sort((a, b) => a.line_number - b.line_number);
    expect(lines.map(({ line_number, unit, base_unit }) => [line_number, unit, base_unit])).toEqual([
      [1, UNITS.piece, UNITS.piece],
      [3, UNITS.litre, UNITS.litre],
    ]);
  });

  it('gives a delivery line the item of its order line', async () => {
    const order = await room.draftOrder('sales', { with: 'NORTH', lines: [{ item: 'SCREW', quantity: 3, unit: UNITS.box }] });
    const delivery = await room.create('clerk', 'erp_delivery', { customer: room.idOf('NORTH') });
    expect(delivery).toMatchObject({ kind: 'delivery', status: 'draft', delivery_number: expect.stringMatching(/^DL-\d{6}$/) });
    const line = await room.create('clerk', 'erp_delivery_line', { delivery: delivery.id, order_line: order.lines[0], item: room.idOf('DESK'), quantity: 5 });
    expect(line).toMatchObject({ line_number: 1, item: room.idOf('SCREW'), unit: UNITS.piece, base_unit: UNITS.piece });
    // An order line that a delivery names cannot be deleted.
    expect(await room.call('sales', 'DELETE', `/data/erp_sales_order_line/${order.lines[0]}`)).toMatchObject({ ok: false });
  });

  it.each(['confirmed', 'closed', 'cancelled'])('an order that is %s cannot be edited, nor its lines', async (status) => {
    const order = await orderIn(status, new Date().toISOString());
    const refused = [
      await room.call('sales', 'PATCH', `/data/erp_sales_order/${order}`, { note: 'Later' }),
      await room.call('sales', 'DELETE', `/data/erp_sales_order/${order}`),
      await room.addOrderLine('sales', order, { item: 'DESK', quantity: 1 }),
    ];
    expect(refused.map(({ ok }) => ok)).toEqual([false, false, false]);
  });

  it('an order that was confirmed once is not deleted, and one that never was is', async () => {
    const reopened = await orderIn('draft', new Date().toISOString());
    expect(await room.call('sales', 'DELETE', `/data/erp_sales_order/${reopened}`)).toMatchObject({
      ok: false, status: 409, message: expect.stringMatching(/^SO-\d{6} has been confirmed before, so it is not deleted\./),
    });
    expect(await room.call('sales', 'DELETE', `/data/erp_sales_order/${await orderIn('draft')}`)).toMatchObject({ ok: true });
  });

  it('nobody writes what the actions keep', async () => {
    const order = await room.draftOrder('sales', { with: 'NORTH', lines: [{ item: 'DESK', quantity: 2 }] });
    await room.call('sales', 'PATCH', `/data/erp_sales_order/${order.id}`, { status: 'confirmed', revision: 7, total: 1, first_confirmed_at: new Date().toISOString() });
    await room.call('sales', 'PATCH', `/data/erp_sales_order_line/${order.lines[0]}`, { ordered_quantity: 9, delivered_quantity: 9, open_quantity: 9, reserved_quantity: 9, billed_quantity: 9 });
    expect((await room.rows('erp_sales_order', { id: order.id }))[0]).toMatchObject({ status: 'draft', revision: 0, first_confirmed_at: null });
    const [line] = await room.rows('erp_sales_order_line', { id: order.lines[0] });
    expect(['ordered', 'delivered', 'open', 'reserved', 'billed'].map((field) => Number(line[`${field}_quantity`]))).toEqual([0, 0, 0, 0, 0]);
  });

  it.each(['sales', 'purchase'] as const)('a confirmed line of a %s order keeps in mind that it got another unit, also when it got the old one back (EX-02-121)', async (side) => {
    const object = `erp_${side}_order_line`;
    const order = await room.draftOrder(side, { with: side === 'sales' ? 'NORTH' : 'MILL', lines: [{ item: 'SCREW', quantity: 3, unit: UNITS.box }, { item: 'SCREW', quantity: 1, unit: UNITS.box }] });
    const save = async (line: string, values: Record<string, unknown>) => {
      expect((await room.call(side === 'sales' ? 'sales' : 'purchasing', 'PATCH', `/data/${object}/${line}`, values)).ok).toBe(true);
      return (await room.rows(object, { id: line }))[0].unit_changed;
    };
    const [changed, more] = order.lines;
    expect(await save(changed, { quantity: 600, unit: UNITS.piece })).toBe(false); // never confirmed yet
    await asConfirmed(object, { id: changed, confirmed: true, unit: UNITS.box });
    expect(await save(changed, { quantity: 600, unit: UNITS.piece })).toBe(true);
    expect(await save(changed, { quantity: 3, unit: UNITS.box })).toBe(true);
    await asConfirmed(object, { id: more, confirmed: true });
    expect(await save(more, { quantity: 4 })).toBe(false);
  });

  it('refuses a unit that the item does not have when it is entered, on lines of orders and of what moves for them', async () => {
    const bag = await room.create('masterData', 'erp_item_unit', { item: room.idOf('SCREW'), unit: 'XBG', base_units_per_unit: 50 });
    for (const { side, line, moved, by } of [
      { side: 'sales', line: 'erp_sales_order_line', moved: 'erp_delivery', by: 'sales' },
      { side: 'purchase', line: 'erp_purchase_order_line', moved: 'erp_purchase_receipt', by: 'purchasing' },
    ] as const) {
      const party = side === 'sales' ? { customer: room.idOf('NORTH') } : { supplier: room.idOf('MILL') };
      const order = await room.draftOrder(side, { with: side === 'sales' ? 'NORTH' : 'MILL', lines: [{ item: 'SCREW', quantity: 3, unit: 'XBG' }] });
      const refused = (line: number) => ({
        ok: false,
        message: `Line ${line}: box is not the code of a unit of SCREW. Under Unit, enter one of these codes: H87 (piece), XBG (bag), XBX (box). If the unit is missing, ask whoever keeps the items to add it.`,
      });
      expect(await room.addOrderLine(side, order.id, { item: 'SCREW', quantity: 1, unit: 'box' })).toMatchObject(refused(2));
      expect(await room.call(by, 'PATCH', `/data/${line}/${order.lines[0]}`, { unit: 'box' })).toMatchObject(refused(1));
      const document = await room.create('clerk', moved, party);
      const movedLine = { [moved.slice(4)]: document.id, order_line: order.lines[0], quantity: 1 };
      expect(await room.call('clerk', 'POST', `/data/${moved}_line`, { ...movedLine, unit: 'box' })).toMatchObject(refused(1));
      expect(await room.create('clerk', `${moved}_line`, { ...movedLine, unit: 'XBG' })).toMatchObject({ unit: 'XBG' });
    }
    // The item loses the unit. The lines keep it, and can still be changed.
    expect((await room.call('masterData', 'DELETE', `/data/erp_item_unit/${bag.id}`)).ok).toBe(true);
    const [line] = await room.rows('erp_sales_order_line');
    expect(await room.call('sales', 'PATCH', `/data/erp_sales_order_line/${line.id}`, { unit: 'XBG', quantity: 4 })).toMatchObject({ ok: true });
  });

  it("prices and supplier items stand in the order of the item's code, also after it has changed", async () => {
    const by = { erp_sales_price: 'masterData', erp_supplier_item: 'purchasing' } as const;
    const codes = async (object: keyof typeof by) =>
      (await room.call(by[object], 'GET', `/data/${object}?sort=item_code`)).data.records.map((row: any) => row.item_code);
    const rows = { erp_sales_price: { currency: 'USD', valid_from: day(), price: 10 }, erp_supplier_item: { supplier: room.idOf('MILL') } };
    const changed = async (code: string) => expect(await room.call('masterData', 'PATCH', `/data/erp_item/${room.idOf('DESK')}`, { code })).toMatchObject({ ok: true });
    for (const [object, values] of Object.entries(rows) as [keyof typeof by, object][])
      for (const [item, unit] of [['SCREW', UNITS.piece], ['DESK', UNITS.piece], ['OIL', UNITS.litre]])
        await room.create(by[object], object, { item: room.idOf(item), unit, ...values, item_code: 'MINE' });
    for (const object of Object.keys(by) as (keyof typeof by)[]) expect(await codes(object)).toEqual(['DESK', 'OIL', 'SCREW']);
    await changed(' table ');
    for (const object of Object.keys(by) as (keyof typeof by)[]) {
      expect(await codes(object)).toEqual(['OIL', 'SCREW', 'TABLE']);
      const [{ id }] = await room.rows(object, { item: room.idOf('DESK') });
      await room.call(by[object], 'PATCH', `/data/${object}/${id}`, { item_code: 'MINE', item: room.idOf('GLUE'), unit: UNITS.litre });
      expect(await codes(object)).toEqual(['GLUE', 'OIL', 'SCREW']);
    }
    await changed('DESK');
  });

  it('one price for everybody from one day on', async () => {
    const price = { item: room.idOf('DESK'), unit: UNITS.piece, currency: 'USD', valid_from: day(), price: 10 };
    await room.create('masterData', 'erp_sales_price', price);
    expect((await room.call('masterData', 'POST', '/data/erp_sales_price', { ...price, price: 12 })).ok).toBe(false);
    expect((await room.call('masterData', 'POST', '/data/erp_sales_price', { ...price, customer: room.idOf('NORTH') })).ok).toBe(true);
    expect((await room.call('masterData', 'POST', '/data/erp_sales_price', { ...price, valid_from: day(1) })).ok).toBe(true);
  });

  it('goods that leave a batch lock the item, with a row that stays at zero', async () => {
    const lockRows = async () => (await room.rows('erp_stock_balance')).filter(({ item, batch }) => item === room.idOf('GLUE') && !batch);
    await room.batch('GLUE', 'L1');
    await room.receive('MAIN', [{ item: 'GLUE', batch: 'L1', quantity: 10 }]);
    expect(await lockRows()).toEqual([]);
    await room.issue('MAIN', [{ item: 'GLUE', batch: 'L1', quantity: 4 }]);
    await room.issue('MAIN', [{ item: 'GLUE', batch: 'L1', quantity: 1 }]);
    expect((await lockRows()).map(({ on_hand, warehouse }) => [Number(on_hand), warehouse])).toEqual([[0, room.idOf('MAIN')]]);
    expect(await room.onHand()).toEqual({ 'GLUE L1 MAIN': 5 });
  });

  it('taking back what came in locks the item too', async () => {
    await room.batch('GLUE', 'L1');
    const { id } = await room.receive('MAIN', [{ item: 'GLUE', batch: 'L1', quantity: 10 }]);
    expect((await room.call('manager', 'POST', `/actions/erp_stock_movement/erp_reverse_movement/${id}`, { params: {} })).ok).toBe(true);
    expect((await room.rows('erp_stock_balance')).filter(({ batch }) => !batch)).toHaveLength(1);
    expect(await room.onHand()).toEqual({});
  });
});
