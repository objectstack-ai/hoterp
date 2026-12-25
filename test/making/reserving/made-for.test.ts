import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { day, UNITS } from '../../fixtures/stock-company';
import { refused } from '../reports/floor';
import { FULL } from '../work-orders/jobs';
import { openReservingForWork, type ReservingForWork } from './acts';

/** Rule 126 of docs/stages/04/design.md, with the numbers of its examples: what is made or bought for a sales order line or for another order's material. */
describe('Made for a customer, or for another work order', () => {
  let shop: ReservingForWork;
  beforeAll(async () => {
    shop = await openReservingForWork();
  });
  afterAll(() => shop?.close());
  beforeEach(() => shop.begin());
  afterEach(async () => {
    await shop.addsUp();
    await shop.workAddsUp();
    await shop.orders.ordersAddUp();
  });
  const sold = (customer: string, quantity: number, item = 'DESK') => shop.orders.confirmed('sales', { with: customer, lines: [{ item, quantity }] });
  /** On hand, reserved for the line, free. */
  const desks = async (line: string) => [(await shop.onHand())['DESK MAIN'] ?? 0, await shop.reservedFor(line), await shop.free('DESK')];
  /** Assemble and Check so many. Answers the Check. */
  const make = async (order: string, quantity: number) => {
    await shop.did(order, 10, quantity);
    return shop.did(order, 20, quantity);
  };
  /** An order without a bill, with materials that are taken when reported. */
  const withoutBill = (product: string, quantity: number, item: string, base_quantity: number, others = {}) =>
    shop.draft(product, quantity, { bill: null, lines: [{ item, base_quantity, how_taken: 'when_reported' }], ...others });

  it('EX-04-56 made for a customer', async () => {
    const { lines: [line] } = await sold('NORTH', 5);
    await shop.holds(FULL);
    const { id } = await shop.released('DESK', 8, { sales_order_line: line });
    await make(id, 8);
    expect(await desks(line)).toEqual([8, 5, 3]);
  });

  it('EX-04-93 made for a customer, elsewhere: into another warehouse nothing is reserved', async () => {
    const { lines: [line] } = await sold('SOUTH', 6);
    await shop.holds(FULL);
    const { id } = await shop.released('DESK', 8, { sales_order_line: line, product_warehouse: shop.idOf('SHOP') });
    await make(id, 8);
    expect([await shop.reservedFor(line), await shop.free('DESK', 'SHOP')]).toEqual([0, 8]);
  });
  it('EX-04-93 while the sales order is reopened nothing is reserved, and the report is posted all the same', async () => {
    const order = await sold('SOUTH', 6);
    await shop.holds(FULL);
    const { id } = await shop.released('DESK', 8, { sales_order_line: order.lines[0] });
    await shop.orders.did('sales', 'reopen', order);
    await make(id, 8);
    expect(await desks(order.lines[0])).toEqual([8, 0, 8]);
  });
  it('EX-04-128 made for a line that changed: the report brings 8 desks into stock and reserves none', async () => {
    const order = await shop.orders.draftOrder('sales', { with: 'NORTH', lines: [{ item: 'DESK', quantity: 8 }] });
    const [line] = order.lines;
    await shop.holds({ ...FULL, LEG: 32 });
    const { id } = await shop.released('DESK', 8, { sales_order_line: line });
    expect(await shop.call('sales', 'PATCH', `/data/erp_sales_order_line/${line}`, { item: shop.idOf('LEG'), quantity: 10, price: 5 })).toMatchObject({ ok: true });
    await shop.orders.did('sales', 'confirm', order);
    await make(id, 8);
    expect([await desks(line), (await shop.onHand())['LEG MAIN'] ?? 0]).toEqual([[8, 0, 8], 0]);
  });
  it('rules 118, 126: whether a batch has expired is asked once the report has dated it', async () => {
    const { lines } = await sold('NORTH', 20, 'PAINT');
    const { id } = await shop.released('PAINT', 20, { bill: null, sales_order_line: lines[0] });
    for (const [batch_number, expires_on] of [['P-1', day(-1)], ['P-2', day(60)]])
      await shop.create('masterData', 'erp_batch', { item: shop.idOf('PAINT'), batch_number, made_on: day(-91), expires_on });
    expect(await shop.did(id, 10, 10, 0, { batch_number: 'P-1' })).toMatchObject({ outcome: 'expiry', was: day(-1), expires_on: day(90) });
    expect(await shop.reservedFor(lines[0])).toBe(10);
    expect(await shop.good(shop.dated(day(-100), id, 10, 10, 0, { batch_number: 'P-2' }))).toMatchObject({ outcome: 'expiry', was: day(60), expires_on: day(-10) });
    expect(await shop.reservedFor(lines[0])).toBe(10);
    await shop.batchesOf('PAINT'); // for the sums after each test
  });

  it('EX-04-93 the reversal releases what the report brought, and is refused once one is gone', async () => {
    const { lines: [line] } = await sold('SOUTH', 6);
    await shop.holds(FULL);
    const { id } = await shop.released('DESK', 8, { sales_order_line: line });
    const check = await make(id, 8);
    expect(await desks(line)).toEqual([8, 6, 2]);
    expect(await shop.reverse(check.id)).toMatchObject({ ok: true });
    expect(await desks(line)).toEqual([0, 0, 0]);

    const again = await shop.did(id, 20, 8);
    expect(await desks(line)).toEqual([8, 6, 2]);
    expect(await shop.sells('DESK', 1)).toMatchObject({ ok: true });
    expect(await shop.reverse(again.id)).toMatchObject({ ok: false });
    expect(await desks(line)).toEqual([7, 6, 1]);
  });
  it('rule 42: a reversal releases only as much as it needs', async () => {
    const { lines: [line] } = await sold('SOUTH', 6);
    await shop.holds(FULL);
    const { id } = await shop.released('DESK', 8, { sales_order_line: line });
    await shop.did(id, 10, 8);
    await shop.did(id, 20, 5);
    const second = await shop.did(id, 20, 3);
    expect(await desks(line)).toEqual([8, 6, 2]);
    await shop.reverse(second.id);
    expect(await desks(line)).toEqual([5, 5, 0]);
  });

  it('what is made for a material of another order is reserved for it, while that order is released', async () => {
    const { TOP, ...others } = FULL;
    await shop.holds({ ...others, BOARD: 100 });
    const desk = await shop.released('DESK', 5);
    const top = await shop.material(desk.id, 'TOP');
    const { id } = await withoutBill('TOP', 8, 'BOARD', 2, { work_order_material: top.id });
    await shop.release(id);
    await shop.did(id, 10, 2);
    expect([await shop.at(desk.id, 'TOP'), await shop.free('TOP')]).toEqual([2, 0]);
    // Whichever way the order reserves, but not while it is changed.
    await shop.tryFree(desk.id);
    await shop.did(id, 10, 2);
    expect([await shop.at(desk.id, 'TOP'), await shop.free('TOP')]).toEqual([2, 2]);
    await shop.reopen(desk.id);
    const third = await shop.did(id, 10, 1);
    expect([await shop.at(desk.id, 'TOP'), await shop.free('TOP')]).toEqual([2, 3]);
    await shop.release(desk.id);
    await shop.did(id, 10, 3);
    expect([await shop.at(desk.id, 'TOP'), await shop.free('TOP')]).toEqual([5, 3]);
    expect(await shop.reverse(third.id)).toMatchObject({ ok: true });
    expect([await shop.at(desk.id, 'TOP'), await shop.free('TOP')]).toEqual([5, 2]);
    // What is reserved for the desks they take themselves.
    await shop.did(desk.id, 10, 5);
    expect([(await shop.onHand())['TOP MAIN'], await shop.at(desk.id, 'TOP')]).toEqual([2, 0]);
  });

  it('what is bought for a material is reserved for it when it is received, and given back when it returns', async () => {
    const { LEG, ...others } = FULL;
    await shop.holds(others);
    const desk = await shop.released('DESK', 5);
    const leg = await shop.material(desk.id, 'LEG');
    const bought = await shop.orders.draftOrder('purchase', { with: 'MILL', lines: [{ item: 'LEG', quantity: 30, price: 1, work_order_material: leg.id }] } as never);
    await shop.orders.did('purchase', 'confirm', bought);
    const receipt = await shop.orders.received({ with: 'MILL', lines: [{ for: bought.lines[0], quantity: 25 }] });
    expect([await shop.at(desk.id, 'LEG'), await shop.free('LEG')]).toEqual([20, 5]);
    await shop.orders.reversed('purchase', receipt);
    expect([await shop.at(desk.id, 'LEG'), await shop.free('LEG')]).toEqual([0, 0]);
  });
  it('rule 126: a purchase order line names a material of its own item only', async () => {
    const desk = await shop.draft('DESK', 5);
    const top = await shop.material(desk.id, 'TOP');
    const bought = await shop.orders.draftOrder('purchase', { with: 'MILL', lines: [{ item: 'LEG', quantity: 5, price: 1, work_order_material: top.id }] } as never);
    expect(await shop.orders.act('purchase', 'confirm', bought)).toMatchObject(refused('FOR_ANOTHER_ITEM', `Line 1 orders LEG, but line 1 of ${desk.number}, which it is for, asks for TOP.`));
  });

  it('EX-04-112 each for the other', async () => {
    const a = await withoutBill('DESK', 2, 'TOP', 1);
    const b = await withoutBill('TOP', 2, 'DESK', 1, { work_order_material: undefined, lines: [{ item: 'DESK', base_quantity: 1, how_taken: 'when_reported' }] });
    expect(await shop.edit('erp_work_order', b.id, { work_order_material: (await shop.material(a.id, 'TOP')).id })).toMatchObject({ ok: true });
    const deskOfB = (await shop.material(b.id, 'DESK')).id;
    expect(await shop.edit('erp_work_order', a.id, { work_order_material: deskOfB })).toMatchObject({ ok: false, status: 409, message: expect.stringContaining(`${a.number}, ${b.number}`) });
    const c = await withoutBill('DESK', 2, 'LEG', 4);
    expect(await shop.edit('erp_work_order', c.id, { work_order_material: deskOfB })).toMatchObject({ ok: true });
    // Two people who save at the same moment can still close one: Release looks again.
    await shop.write('erp_work_order', { id: a.id, work_order_material: deskOfB });
    expect(await shop.tryRelease(a.id)).toMatchObject(refused('WORK_ORDER_NOT_READY', expect.stringContaining(`${a.number}, ${b.number}`)));
  });
  it('rule 126: an order is not made for a material of its own, nor for another item, nor for two at once', async () => {
    const { id, number } = await withoutBill('DESK', 2, 'DESK', 1, { lines: [{ item: 'DESK', base_quantity: 1, how_taken: 'by_hand' }] });
    expect(await shop.edit('erp_work_order', id, { work_order_material: (await shop.material(id, 'DESK')).id })).toMatchObject({ ok: false, status: 409, message: `${number} is not made for a material of its own.` });
    const order = await shop.orders.draftOrder('sales', { with: 'NORTH', lines: [{ item: 'LEG', quantity: 1 }, { item: 'DESK', quantity: 1 }] });
    expect(await shop.edit('erp_work_order', id, { sales_order_line: order.lines[0] })).toMatchObject({ ok: false, status: 409, message: expect.stringContaining(order.number) });
    const other = await withoutBill('TOP', 1, 'DESK', 1);
    expect(await shop.edit('erp_work_order', id, { sales_order_line: order.lines[1], work_order_material: (await shop.material(other.id, 'DESK')).id })).toMatchObject({ ok: false, status: 400 });
    expect(await shop.edit('erp_work_order', id, { sales_order_line: order.lines[1] })).toMatchObject({ ok: true });
  });

  it('rule 126: Release refuses an order whose line has been given another item since', async () => {
    const order = await shop.orders.draftOrder('sales', { with: 'NORTH', lines: [{ item: 'DESK', quantity: 1 }] });
    const { id } = await shop.draft('DESK', 1, { sales_order_line: order.lines[0] });
    expect(await shop.call('sales', 'PATCH', `/data/erp_sales_order_line/${order.lines[0]}`, { item: shop.idOf('LEG'), unit: UNITS.piece })).toMatchObject({ ok: true });
    expect(await shop.tryRelease(id)).toMatchObject(refused('WORK_ORDER_NOT_READY', expect.stringContaining(`It makes DESK, but line 1 of ${order.number}, which it is made for, asks for LEG.`)));
  });

  describe('rule 107: what was for something that is deleted stays without the link', () => {
    const linksOf = async (object: string, id: string) => {
      const [{ sales_order_line, work_order_material }] = await shop.rows(object, { id });
      return [sales_order_line ?? null, work_order_material ?? null];
    };
    it('a line of a sales order', async () => {
      const order = await shop.orders.draftOrder('sales', { with: 'NORTH', lines: [{ item: 'DESK', quantity: 5 }] });
      const { id } = await shop.released('DESK', 5, { sales_order_line: order.lines[0] });
      expect(await shop.call('sales', 'DELETE', `/data/erp_sales_order_line/${order.lines[0]}`)).toMatchObject({ ok: true });
      expect(await linksOf('erp_work_order', id)).toEqual([null, null]);
    });
    /** Whatever names a material: a confirmed purchase order, a request, and a released work order. */
    const naming = async (material: string) => {
      const bought = await shop.orders.draftOrder('purchase', { with: 'MILL', lines: [{ item: 'TOP', quantity: 1, price: 1, work_order_material: material }] } as never);
      await shop.orders.did('purchase', 'confirm', bought);
      const request = await shop.create('production', 'erp_purchase_request', {});
      const line = await shop.create('production', 'erp_purchase_request_line', { purchase_request: request.id, item: shop.idOf('TOP'), quantity: 1, warehouse: shop.idOf('MAIN'), work_order_material: material });
      const { id } = await withoutBill('TOP', 1, 'BOARD', 1, { work_order_material: material });
      await shop.release(id);
      return async () => [...(await linksOf('erp_purchase_order_line', bought.lines[0])), ...(await linksOf('erp_purchase_request_line', line.id)), ...(await linksOf('erp_work_order', id))];
    };
    it.each(['the material', 'its draft order', 'Load Bill'])('%s', async (what) => {
      const desk = await shop.draft('DESK', 5);
      const top = await shop.material(desk.id, 'TOP');
      const links = await naming(top.id);
      expect((await links()).filter(Boolean)).toEqual([top.id, top.id, top.id]);
      const answer = what === 'the material' ? await shop.remove('erp_work_order_material', top.id) : what === 'Load Bill' ? await shop.tryLoadBill(desk.id) : await shop.remove('erp_work_order', desk.id);
      expect(answer).toMatchObject({ ok: true });
      expect((await links()).filter(Boolean)).toEqual([]);
      expect(await shop.rows('erp_work_order_material', { id: top.id })).toEqual([]);
    });
  });

  it('Copy takes nothing along about what the order was made for', async () => {
    const { lines: [line] } = await sold('NORTH', 5);
    const { id } = await shop.draft('DESK', 8, { sales_order_line: line });
    expect(await shop.order((await shop.copy(id)).id)).toMatchObject({ sales_order_line: null, work_order_material: null });
  });
});
