import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { UNITS } from '../fixtures/stock-company';
import { openConfirming } from '../orders/confirming/acts';
import { requesting } from './acts';

/** The worked examples of docs/stages/02/examples.md about purchase requests, through the app. */
describe('Purchase requests, the worked examples', () => {
  const open = async () => {
    const room = await openConfirming();
    return { ...room, ...requesting(room) };
  };
  let room: Awaited<ReturnType<typeof open>>;
  beforeAll(async () => {
    room = await open();
  });
  afterAll(() => room?.close());
  beforeEach(async () => {
    const forget = (object: string) => room.stack.kernel.getService<any>('objectql').delete(object, { where: { id: { $ne: null } }, multi: true, context: { isSystem: true } });
    await forget('erp_reorder_level');
    await room.empty();
    for (const [item, supplier] of [['SCREW', 'MILL'], ['OIL', 'PAINTCO']]) await prefers(item, supplier);
  });
  afterEach(() => room.ordersAddUp());

  const prefers = async (item: string, supplier: string | null) =>
    expect((await room.call('masterData', 'PATCH', `/data/erp_item/${room.idOf(item)}`, { preferred_supplier: supplier && room.idOf(supplier) })).ok).toBe(true);
  const { box, piece, litre } = UNITS;

  it('EX-02-45 orders from requests', async () => {
    const { lines, number } = await room.requested([['SCREW', 500], ['OIL', 20], [null, 1, { description: 'office chair, blue' }]]);
    const first = await room.order(lines);
    expect(first).toMatchObject({ ok: true });
    const [mill, paint] = await room.purchaseOrders();
    expect([mill, paint]).toMatchObject([
      { supplier: 'MILL', lines: [['SCREW', 'MAIN', 500, piece]], links: [{ request: lines[0] }] },
      { supplier: 'PAINTCO', lines: [['OIL', 'MAIN', 20, litre]], links: [{ request: lines[1] }] },
    ]);
    expect(first.data).toMatchObject({ made: [{ order: mill.number, lines: '1' }, { order: paint.number, lines: '1' }], no_item: `${number} · 3` });
    const second = await room.order(lines);
    expect(second).toMatchObject({ ok: false, status: 409, code: 'NOTHING_TO_ORDER' });
    for (const named of [mill.number, paint.number, `${number} · 3`]) expect(second.message).toContain(named);
    expect(await room.purchaseOrders()).toHaveLength(2);
  });

  /** MAIN holds 90 SCREW, on order 200, requested 30, sold 150. */
  const lowWithOrders = async () => {
    await room.receive('MAIN', [{ item: 'SCREW', quantity: 90 }]);
    const level = await room.level('SCREW', 100, 400);
    await room.confirmed('purchase', { with: 'MILL', lines: [{ item: 'SCREW', quantity: 1, unit: box }] });
    await room.requested([['SCREW', 30]]);
    await room.confirmed('sales', { with: 'NORTH', lines: [{ item: 'SCREW', quantity: 150 }] });
    return level;
  };

  it('EX-02-46 and 47 running low counts orders and requests, and Request asks for the rest', async () => {
    const level = await lowWithOrders();
    expect(await room.requestLow([level])).toMatchObject({ ok: false, code: 'NOTHING_TO_REQUEST' });
    await room.confirmed('sales', { with: 'NORTH', lines: [{ item: 'SCREW', quantity: 80 }] });
    expect(await room.requestLow([level])).toMatchObject({ ok: true });
    const [, made] = await room.requests();
    expect(made).toMatchObject({ status: 'draft', lines: [['SCREW', 'MAIN', 310, piece]] });
    // Still low, and the draft has it all.
    const again = await room.requestLow([level], 'clerk');
    expect(again).toMatchObject({ ok: false, code: 'NOTHING_TO_REQUEST' });
    expect(again.message).toContain(made.number);
    await room.asks('submit', made.id);
    expect((await room.requestLow([level])).message).toContain('Not low');
  });

  it('EX-02-48 what an order is missing', async () => {
    await room.receive('MAIN', [{ item: 'DESK', quantity: 4 }]);
    const sold = await room.confirmed('sales', { with: 'NORTH', lines: [{ item: 'DESK', quantity: 10, promised_on: '2030-03-01' }] });
    await room.confirmed('purchase', { with: 'MILL', lines: [{ item: 'DESK', quantity: 3, sales_order_line: sold.lines[0] }] });
    const answer = await room.asks('missing', sold.id);
    const [made] = await room.requests();
    expect(answer.data).toMatchObject({ id: made.id, request: made.number });
    expect(made.lines).toEqual([['DESK', 'MAIN', 3, piece]]);
    expect((await room.rows('erp_purchase_request_line', { id: made.ids[0] }))[0]).toMatchObject({ sales_order_line: sold.lines[0], needed_by: '2030-03-01' });
    expect(await room.ask('missing', sold.id)).toMatchObject({ ok: false, message: `Nothing is missing for ${sold.number}: stock and what is on its way cover it.` });
  });

  it.each([[200, 1, box], [100, 200, piece]])('EX-02-73 a request in boxes, of %i at the end', async (size, quantity, unit) => {
    const [held] = await room.rows('erp_item_unit', { item: room.idOf('SCREW') });
    const holds = async (base_units_per_unit: number) =>
      expect((await room.call('masterData', 'PATCH', `/data/erp_item_unit/${held.id}`, { base_units_per_unit })).ok).toBe(true);
    await holds(200);
    const { lines: [line] } = await room.requested([['SCREW', 3, { unit: box }]]);
    await room.confirmed('purchase', { with: 'MILL', lines: [{ item: 'SCREW', quantity: 400, purchase_request_line: line }] });
    expect(await room.stillAsked(line)).toEqual([400, 200]);
    await holds(size);
    expect(await room.order([line], 'MILL')).toMatchObject({ ok: true });
    expect((await room.purchaseOrders())[1].lines).toEqual([['SCREW', 'MAIN', quantity, unit]]);
    await holds(Number(held.base_units_per_unit));
  });

  it('EX-02-74 withdrawing a request', async () => {
    const { id, number, lines } = await room.requested([['DESK', 4]]);
    await room.order(lines, 'MILL');
    const [order] = await room.purchaseOrders();
    expect(await room.ask('withdraw', id)).toMatchObject({
      ok: false, status: 409, message: `${order.number} already orders from ${number}, so it cannot be withdrawn. Ask Purchasing to cancel that order first.`,
    });
    expect(await room.status(id)).toBe('submitted');
    await room.did('purchase', 'cancel', order);
    await room.asks('withdraw', id);
    expect([await room.status(id), await room.stillAsked(lines[0])]).toEqual(['draft', [null, null]]);
  });

  it.each([[100, undefined], [4, 6]])('EX-02-76 nothing is missing, with %i on hand', async (stock, missing) => {
    await room.receive('MAIN', [{ item: 'DESK', quantity: stock }]);
    const sold = await room.confirmed('sales', { with: 'NORTH', reserve_stock: 'by_hand', lines: [{ item: 'DESK', quantity: 10 }] });
    expect((await room.ask('missing', sold.id)).ok).toBe(Boolean(missing));
    expect((await room.requests()).map(({ lines }) => lines)).toEqual(missing ? [[['DESK', 'MAIN', missing, piece]]] : []);
  });

  it('EX-02-79, the first case: what is requested is not ordered twice', async () => {
    await room.receive('MAIN', [{ item: 'SCREW', quantity: 90 }]);
    const level = await room.level('SCREW', 200, 400);
    const { lines } = await room.requested([['SCREW', 100]]);
    await room.order(lines);
    expect(await room.orderLow([level])).toMatchObject({ ok: true });
    expect((await room.purchaseOrders()).map((order) => order.lines)).toEqual([[['SCREW', 'MAIN', 100, piece]], [['SCREW', 'MAIN', 210, piece]]]);
  });
});
