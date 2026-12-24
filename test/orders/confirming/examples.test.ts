import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { day, UNITS } from '../../fixtures/stock-company';
import { openConfirming, type Confirming } from './acts';

/** Rules 26, 29 to 32 and 41 of docs/stages/02/design.md, through the app as the role that does the work. */
describe('Orders are confirmed, changed, closed and copied', () => {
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

  it('EX-02-31 a higher quantity', async () => {
    await room.receive('MAIN', [{ item: 'DESK', quantity: 8 }]);
    const order = await room.confirmed('sales', { with: 'NORTH', lines: [{ item: 'DESK', quantity: 6 }] });
    await room.did('sales', 'reopen', order);
    await room.edit('sales', order.lines[0], { quantity: 10 });
    expect(await room.line('sales', order.lines[0])).toMatchObject({ ordered: 6, reserved: 6 });
    await room.did('sales', 'confirm', order);
    expect(await room.line('sales', order.lines[0])).toMatchObject({ ordered: 10, reserved: 8, open: 10 });
    expect(await room.free('DESK')).toBe(0);
  });

  it('EX-02-52 five hundred lines', async () => {
    for (const [count, answer] of [
      [501, { ok: false, code: 'ORDER_TOO_LONG', message: expect.stringMatching(/ has 501 lines, and an order has at most 500\./) }],
      [500, { ok: true }],
    ] as const) {
      const order = await room.draftOrder('purchase', { with: 'MILL', lines: [] });
      await room.seedLines('purchase', order.id, Array.from({ length: count }, () => ({ item: 'DESK', quantity: 1 })));
      expect(await room.act('purchase', 'confirm', order)).toMatchObject(answer);
    }
  });

  it('EX-02-54 a box that changes between two Confirms', async () => {
    const order = await room.confirmed('purchase', { with: 'MILL', lines: [{ item: 'SCREW', quantity: 3, unit: UNITS.box }] });
    expect(await room.line('purchase', order.lines[0])).toMatchObject({ ordered: 600 });
    await room.unitHolds('SCREW', UNITS.box, 250);
    await room.did('purchase', 'reopen', order);
    const added = await room.addOrderLine('purchase', order.id, { item: 'SCREW', quantity: 1, unit: UNITS.box });
    await room.did('purchase', 'confirm', order);
    expect(await room.line('purchase', order.lines[0])).toMatchObject({ ordered: 600 });
    expect(await room.line('purchase', (added.data.record ?? added.data).id)).toMatchObject({ ordered: 250 });
    expect(await room.head('purchase', order)).toMatchObject({ status: 'confirmed', revision: 2 });
  });

  it('EX-02-60 Reserve and Release', async () => {
    await room.receive('MAIN', [{ item: 'DESK', quantity: 10 }]);
    const order = await room.draftOrder('sales', { with: 'NORTH', lines: [{ item: 'DESK', quantity: 4 }] });
    expect(await room.act('sales', 'reserve', order)).toMatchObject({ ok: false, message: `${order.number} is a draft. Confirm it first.` });
    await room.did('sales', 'confirm', order);
    await room.did('sales', 'reopen', order);
    expect(await room.act('sales', 'reserve', order)).toMatchObject({ ok: false, code: 'ORDER_IS_DRAFT' });
    await room.did('sales', 'release', order);
    expect(await room.free('DESK')).toBe(10);
    await room.did('sales', 'confirm', order);
    expect(await room.line('sales', order.lines[0])).toMatchObject({ open: 4, reserved: 0 });
    expect(await room.head('sales', order)).toMatchObject({ reserve_stock: 'by_hand' });
  });

  it('EX-02-67 what Confirm refuses', async () => {
    const inactive = (object: string, code: string, active: boolean) => room.call('masterData', 'PATCH', `/data/${object}/${room.idOf(code)}`, { active });
    const refused = async (lines: Record<string, unknown>[], message: RegExp, others: Record<string, unknown> = {}) => {
      const order = await room.draftOrder('sales', { with: 'NORTH', lines: lines as any, ...others });
      return { order, refuses: async () => expect(await room.act('sales', 'confirm', order)).toMatchObject({ ok: false, message: expect.stringMatching(message) }) };
    };
    const desk = { item: 'DESK', quantity: 1 };
    const customer = await refused([desk], /^North is inactive, so SO-\d{6} cannot be confirmed\.$/);
    expect(await inactive('erp_customer', 'NORTH', false)).toMatchObject({ ok: true });
    await customer.refuses();
    await inactive('erp_customer', 'NORTH', true);
    const item = await refused([desk], /^Line 1: DESK is inactive and cannot be ordered\.$/);
    const again = await room.confirmed('sales', { with: 'NORTH', lines: [desk] });
    expect(await inactive('erp_item', 'DESK', false)).toMatchObject({ ok: true });
    await item.refuses();
    await room.did('sales', 'reopen', again);
    await room.did('sales', 'confirm', again);
    await inactive('erp_item', 'DESK', true);
    await (await refused([{ ...desk, warehouse: null }], /^Line 1: choose the warehouse for DESK\.$/)).refuses();
    await (await refused([desk], /^The date .* is later than today/, { order_date: day(1) })).refuses();
    await (await refused([{ ...desk, promised_on: day(-1) }], /^Line 1: DESK cannot be promised on .*, because the order is dated /)).refuses();
    await (await refused([{ item: 'ASSEMBLY', quantity: 1, warehouse: 'MAIN' }], /^Line 1: ASSEMBLY is a service and has no warehouse\./)).refuses();
  });

  it('EX-02-77 linked lines have the same item', async () => {
    const sale = await room.draftOrder('sales', { with: 'NORTH', lines: [{ item: 'DESK', quantity: 2 }] });
    const order = await room.draftOrder('purchase', { with: 'MILL', lines: [{ item: 'SCREW', quantity: 2, sales_order_line: sale.lines[0] }] });
    expect(await room.act('purchase', 'confirm', order)).toMatchObject({
      ok: false, message: `Line 1 orders SCREW, but line 1 of ${sale.number}, which it is for, asks for DESK.`,
    });
  });

  it('EX-02-112 nothing left to order, and dates', async () => {
    const order = await room.confirmed('sales', { with: 'NORTH', lines: [{ item: 'DESK', quantity: 2, promised_on: day(5) }] });
    const [line] = order.lines;
    expect(await room.act('sales', 'dates', { id: line }, { promised_on: null })).toMatchObject({ ok: true });
    expect((await room.rows('erp_sales_order_line', { id: line }))[0].promised_on).toBeNull();
    expect(await room.act('sales', 'dates', { id: line }, { promised_on: day(-1) })).toMatchObject({ ok: false, code: 'BEFORE_ORDER_DATE' });
    await room.did('sales', 'reopen', order);
    await room.edit('sales', line, { quantity: 0 });
    expect(await room.act('sales', 'confirm', order)).toMatchObject({ ok: false, message: expect.stringMatching(/^Every line of SO-\d{6} is zero\./) });
    await room.edit('sales', line, { quantity: 2 });
    await room.addOrderLine('sales', order.id, { item: 'DESK', quantity: 0 });
    expect(await room.act('sales', 'confirm', order)).toMatchObject({ ok: false, code: 'ZERO_ON_NEW_LINE' });
  });

  it('EX-02-115 one line down, another up', async () => {
    await room.receive('MAIN', [{ item: 'DESK', quantity: 10 }]);
    const order = await room.confirmed('sales', { with: 'NORTH', lines: [{ item: 'DESK', quantity: 2 }, { item: 'DESK', quantity: 8 }] });
    const reserved = async () => [(await room.line('sales', order.lines[0])).reserved, (await room.line('sales', order.lines[1])).reserved];
    expect(await reserved()).toEqual([2, 8]);
    await room.did('sales', 'reopen', order);
    await room.edit('sales', order.lines[0], { quantity: 6 });
    await room.edit('sales', order.lines[1], { quantity: 4 });
    await room.did('sales', 'confirm', order);
    expect(await reserved()).toEqual([6, 4]);
    expect(await room.free('DESK')).toBe(0);
  });

  // What Receive puts on its draft is card 7's: test/orders/delivering.
  it.each([['A', 750], ['B', 800]])('EX-02-121 a unit changed and changed back: case %s', async (which, ordered) => {
    const order = await room.confirmed('purchase', { with: 'MILL', lines: [{ item: 'SCREW', quantity: 3, unit: UNITS.box, price: null }] });
    await room.unitHolds('SCREW', UNITS.box, 250);
    await room.did('purchase', 'reopen', order);
    const [line] = order.lines;
    if (which === 'A') {
      await room.edit('purchase', line, { quantity: 600, unit: UNITS.piece });
      await room.edit('purchase', line, { quantity: 3, unit: UNITS.box });
    } else await room.edit('purchase', line, { quantity: 4 });
    expect(await room.line('purchase', line)).toMatchObject({ ordered: 600 });
    await room.did('purchase', 'confirm', order);
    expect(await room.line('purchase', line)).toMatchObject({ ordered });
    expect(await room.head('purchase', order)).toMatchObject({ revision: 2 });
  });
});
