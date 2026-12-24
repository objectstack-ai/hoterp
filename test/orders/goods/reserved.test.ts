import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { countroom } from '../../counts/countroom';
import { day } from '../../fixtures/stock-company';
import { openGoods, type Goodsroom } from './acts';

/**
 * Reserved stock is not for others, and goods bought for an order go to it: rules 42, 44 and 45 of docs/stages/02/design.md.
 */
describe('Receipts, deliveries and what is reserved', () => {
  let room: Goodsroom;
  beforeAll(async () => {
    room = await openGoods();
  });
  afterAll(() => room?.close());
  beforeEach(() => room.start());
  afterEach(async () => {
    await room.addsUp();
    await room.ordersAddUp();
  });
  const line = (id: string) => room.line('sales', id);

  describe('and what is reserved', () => {
    const issue = (quantity: number, others: Record<string, unknown> = {}) =>
      room.move({ type: 'issue', from: 'MAIN', lines: [{ item: 'DESK', quantity }], ...others }, 'manager');

    it('EX-02-14 reserved goods are not for others', async () => {
      await room.desks(10);
      const order = await room.sold(8);
      expect(await issue(3)).toMatchObject({ ok: false, status: 409, message: `3 DESK cannot leave MAIN: 10 can be used there, and 8 are reserved for ${order.number}.` });
      expect(await room.move({ type: 'transfer', from: 'MAIN', to: 'SHOP', lines: [{ item: 'DESK', quantity: 3 }] })).toMatchObject({ ok: false, code: 'RESERVED_FOR_OTHERS' });
      expect(await issue(2, { reason: 'own_use' })).toMatchObject({ ok: true });
      expect(await issue(1, { reason: 'sample' })).toMatchObject({ ok: false, code: 'RESERVED_FOR_OTHERS' });
      expect(await room.onHand()).toEqual({ 'DESK MAIN': 8 });
      expect(await line(order.line)).toMatchObject({ reserved: 8 });
    });

    it('EX-02-15 who comes later waits', async () => {
      await room.desks(10);
      const [north, south] = [await room.sold(8), await room.sold(5, { with: 'SOUTH' })];
      expect([(await line(north.line)).reserved, (await line(south.line)).reserved]).toEqual([8, 2]);
      expect(await room.deliver(south.line, 5, { with: 'SOUTH' })).toMatchObject({ ok: false, message: `5 DESK cannot leave MAIN: 10 can be used there, and 8 are reserved for ${north.number}.` });
      expect(await room.deliver(south.line, 2, { with: 'SOUTH' })).toMatchObject({ ok: true });
      expect(await room.onHand()).toEqual({ 'DESK MAIN': 8 });
      expect(await line(south.line)).toMatchObject({ open: 3, reserved: 0 });
      expect(await room.deliver(north.line, 8)).toMatchObject({ ok: true });
      expect(await room.onHand()).toEqual({});
    });

    it('EX-02-16 reserved across batches', async () => {
      for (const batch of ['L1', 'L2']) await room.batch('GLUE', batch, day(30));
      await room.receive('MAIN', [{ item: 'GLUE', batch: 'L1', quantity: 10 }, { item: 'GLUE', batch: 'L2', quantity: 10 }]);
      const { lines: [glue] } = await room.confirmed('sales', { with: 'NORTH', lines: [{ item: 'GLUE', quantity: 15 }] });
      const use = (batch: string) => room.move({ type: 'issue', from: 'MAIN', reason: 'own_use', lines: [{ item: 'GLUE', batch, quantity: 5 }] });
      expect(await use('L1')).toMatchObject({ ok: true });
      expect(await use('L2')).toMatchObject({ ok: false, message: expect.stringMatching(/^5\.000 GLUE cannot leave MAIN: 15\.000 can be used there, and 15\.000 are reserved for SO-\d{6}\.$/) });
      expect(await line(glue)).toMatchObject({ reserved: 15 });
      expect(await room.free('GLUE')).toBe(0);
    });

    it('EX-02-18 expired goods cannot be reserved', async () => {
      await room.batch('GLUE', 'L1', day(-1));
      await room.batch('GLUE', 'L2', day(30));
      await room.receive('MAIN', [{ item: 'GLUE', batch: 'L1', quantity: 4 }, { item: 'GLUE', batch: 'L2', quantity: 10 }]);
      const { lines: [glue] } = await room.confirmed('sales', { with: 'NORTH', lines: [{ item: 'GLUE', quantity: 12 }] });
      expect(await line(glue)).toMatchObject({ reserved: 10, open: 12 });
      await room.issue('MAIN', [{ item: 'GLUE', batch: 'L1', quantity: 4 }], { reason: 'scrap' });
      expect(await line(glue)).toMatchObject({ reserved: 10 });
      expect(await room.onHand()).toEqual({ 'GLUE L2 MAIN': 10 });
    });

    it('EX-02-19 a count finds less', async () => {
      await room.desks(10);
      const [north, south] = [await room.sold(6), await room.sold(4, { with: 'SOUTH' })];
      const counts = countroom(room);
      const count = await counts.startCount();
      await counts.add(count.id, 'DESK', 7);
      expect(await counts.postCount(count.id)).toMatchObject({ ok: true });
      expect(await room.free('DESK')).toBe(-3);
      expect(await room.deliver(north.line, 6)).toMatchObject({ ok: true });
      expect(await room.onHand()).toEqual({ 'DESK MAIN': 1 });
      expect(await room.free('DESK')).toBe(-3);
      expect(await room.deliver(south.line, 4, { with: 'SOUTH' })).toMatchObject({ ok: false, code: 'NOT_ENOUGH_STOCK' });
      expect(await room.deliver(south.line, 1, { with: 'SOUTH' })).toMatchObject({ ok: true });
      expect(await line(south.line)).toMatchObject({ open: 3, reserved: 3 });
      expect(await room.free('DESK')).toBe(-3);
    });

    it('EX-02-23 delivered from the other warehouse', async () => {
      await room.desks(10);
      await room.desks(4, 'SHOP');
      const order = await room.sold(6);
      expect(await room.deliver(order.line, 4, { warehouse: 'SHOP' })).toMatchObject({ ok: true });
      expect(await line(order.line)).toMatchObject({ delivered: 4, open: 2, reserved: 2 });
      expect(await room.onHand()).toEqual({ 'DESK MAIN': 10 });
      expect(await room.free('DESK')).toBe(8);
    });

    it('EX-02-24 a receipt entered by mistake', async () => {
      const purchase = await room.confirmed('purchase', { with: 'MILL', lines: [{ item: 'DESK', quantity: 10 }] });
      const receipt = await room.received({ with: 'MILL', supplier_document_number: 'M-77', lines: [{ for: purchase.lines[0], quantity: 10 }] });
      const order = await room.sold(8);
      expect(await room.reverseGoods('purchase', receipt)).toMatchObject({
        ok: false, message: `10 DESK cannot leave MAIN: 10 can be used there, and 8 are reserved for ${order.number}.`,
      });
      await room.did('sales', 'release', order);
      const { id } = await room.reversed('purchase', receipt);
      expect(await room.onHand()).toEqual({});
      expect(await room.line('purchase', purchase.lines[0])).toMatchObject({ delivered: 0, open: 10 });
      expect(await room.goodsHead('purchase', { id })).toMatchObject({ status: 'reversal', supplier: room.idOf('MILL'), supplier_document_number: 'M-77' });
    });

    it('EX-02-55 a batch expires after it was reserved', async () => {
      for (const batch of ['L2', 'L3']) await room.batch('GLUE', batch, day(30));
      await room.receive('MAIN', [{ item: 'GLUE', batch: 'L2', quantity: 10 }, { item: 'GLUE', batch: 'L3', quantity: 5 }]);
      const { lines: [glue] } = await room.confirmed('sales', { with: 'NORTH', lines: [{ item: 'GLUE', quantity: 12 }] });
      await room.expires('L2', day(-1));
      const take = (batch: string, quantity: number, reason: string) => room.move({ type: 'issue', from: 'MAIN', reason, lines: [{ item: 'GLUE', batch, quantity }] }, 'manager');
      expect(await take('L3', 1, 'own_use')).toMatchObject({ ok: false, message: expect.stringContaining('5.000 can be used there, and 12.000 are reserved') });
      expect(await take('L2', 10, 'scrap')).toMatchObject({ ok: true });
      expect(await room.deliver(glue, 5, { lines: [{ for: glue, quantity: 5, batch: 'L3' }] })).toMatchObject({ ok: true });
      expect(await line(glue)).toMatchObject({ delivered: 5, open: 7, reserved: 7 });
      expect(await room.onHand()).toEqual({});
    });

    it('EX-02-93 another warehouse\'s reservation', async () => {
      await room.desks(6);
      await room.desks(4, 'SHOP');
      const north = await room.sold(6);
      const south = await room.confirmed('sales', { with: 'SOUTH', lines: [{ item: 'DESK', quantity: 4, warehouse: 'SHOP' }] });
      expect(await room.deliver(north.line, 4, { warehouse: 'SHOP' })).toMatchObject({ ok: false, message: `4 DESK cannot leave SHOP: 4 can be used there, and 4 are reserved for ${south.number}.` });
      expect(await line(north.line)).toMatchObject({ delivered: 0, reserved: 6 });
    });

    it('EX-02-103 other is not scrap', async () => {
      await room.desks(10);
      await room.sold(8);
      expect(await issue(3, { reason: 'other', note: 'Lent to the fair' })).toMatchObject({ ok: false, code: 'RESERVED_FOR_OTHERS' });
      expect(await issue(3, { reason: 'scrap' })).toMatchObject({ ok: true });
      expect(await room.onHand()).toEqual({ 'DESK MAIN': 7 });
      expect(await room.free('DESK')).toBe(-1);
    });

    it('names every item that is reserved, and the orders in the order in which they are served', async () => {
      await room.receive('MAIN', [{ item: 'DESK', quantity: 10 }, { item: 'SCREW', quantity: 10 }]);
      const [late, , early] = [await room.sold(3, { lines: [{ item: 'DESK', quantity: 3, promised_on: day(9) }] }), null, await room.sold(3, { lines: [{ item: 'DESK', quantity: 3, promised_on: day(2) }] })];
      const undated = await room.confirmed('sales', { with: 'SOUTH', lines: [{ item: 'DESK', quantity: 4 }, { item: 'SCREW', quantity: 9 }] });
      const answer = await room.move({ type: 'issue', from: 'MAIN', lines: [{ item: 'DESK', quantity: 1 }, { item: 'SCREW', quantity: 2 }] });
      expect(answer.message!.split('\n')).toEqual([
        `1 DESK cannot leave MAIN: 10 can be used there, and 10 are reserved for ${early.number}, ${late.number}, ${undated.number}.`,
        `2 SCREW cannot leave MAIN: 10 can be used there, and 9 are reserved for ${undated.number}.`,
        'Nothing was posted.',
      ]);
    });
  });

  describe('of goods bought for an order', () => {
    /** SOUTH's order for a number of DESK, and a confirmed purchase order that names its line. */
    const boughtFor = async (asked: number, bought: number, others: Record<string, unknown> = {}, item = 'DESK') => {
      const order = await room.confirmed('sales', { with: 'SOUTH', lines: [{ item, quantity: asked }], ...others });
      const purchase = await room.confirmed('purchase', { with: 'MILL', lines: [{ item, quantity: bought, sales_order_line: order.lines[0] }] });
      return { order, line: order.lines[0], purchase, bought: purchase.lines[0] };
    };
    const receive = (line: string, quantity: number, others: Record<string, unknown> = {}) => room.received({ with: 'MILL', lines: [{ for: line, quantity }], ...others });
    const reservedFor = async (id: string) => (await line(id)).reserved;

    it('EX-02-22 bought for an order, before the job runs', async () => {
      const north = await room.sold(5, { lines: [{ item: 'DESK', quantity: 5, promised_on: day(1) }] });
      const { line: south, bought } = await boughtFor(6, 8);
      await receive(bought, 8);
      expect([await reservedFor(south), await reservedFor(north.line)]).toEqual([6, 0]);
      expect(await room.free('DESK')).toBe(2);
    });

    it('EX-02-59 when goods bought for an order are not reserved for it', async () => {
      const cases: [others: Record<string, unknown>, before: 'reopen' | 'close' | null, reserved: number, free: [number, string]][] = [
        [{ reserve_stock: 'by_hand' }, null, 6, [2, 'MAIN']],
        [{ warehouse: 'SHOP' }, null, 0, [8, 'SHOP']],
        [{}, 'reopen', 0, [8, 'MAIN']],
        [{}, 'close', 0, [8, 'MAIN']],
      ];
      for (const [{ warehouse, ...others }, before, reserved, [free, place]] of cases) {
        await room.start();
        const { order, line: south, bought } = await boughtFor(6, 8, others);
        if (before) await room.did('sales', before, order);
        await receive(bought, 8, warehouse ? { warehouse } : {});
        expect([await reservedFor(south), await room.free('DESK', place)], JSON.stringify([warehouse, others, before])).toEqual([reserved, free]);
      }
      await room.start();
      await room.batch('GLUE', 'L1', day(-1));
      const { line: south, bought } = await boughtFor(6, 8, {}, 'GLUE');
      await receive(bought, 8, { lines: [{ for: bought, quantity: 8, batch: 'L1' }] });
      expect(await reservedFor(south)).toBe(0);
    });

    it('EX-02-81 the line became another item', async () => {
      const order = await room.draftOrder('sales', { with: 'SOUTH', lines: [{ item: 'DESK', quantity: 6 }] });
      const purchase = await room.confirmed('purchase', { with: 'MILL', lines: [{ item: 'DESK', quantity: 8, sales_order_line: order.lines[0] }] });
      await room.edit('sales', order.lines[0], { item: room.idOf('SCREW'), price: 1 });
      await room.did('sales', 'confirm', order);
      await receive(purchase.lines[0], 8);
      expect(await reservedFor(order.lines[0])).toBe(0);
      expect([await room.free('DESK'), await room.free('SCREW')]).toEqual([8, 0]);
    });

    it('two lines of a receipt for one sales order line reserve together no more than is open', async () => {
      const { line: south, purchase } = await boughtFor(6, 4);
      await room.did('purchase', 'reopen', purchase);
      const added = await room.addOrderLine('purchase', purchase.id, { item: 'DESK', quantity: 4, sales_order_line: south } as any);
      await room.did('purchase', 'confirm', purchase);
      const receipt = await room.received({ with: 'MILL', lines: [{ for: purchase.lines[0], quantity: 4 }, { for: (added.data.record ?? added.data).id, quantity: 4 }] });
      expect(await reservedFor(south)).toBe(6);
      await room.reversed('purchase', receipt);
      expect(await reservedFor(south)).toBe(0);
    });

    it('EX-02-109 the receipt was wrong, also when the order was reopened since', async () => {
      for (const reopened of [false, true]) {
        await room.start();
        const { order, line: south, bought } = await boughtFor(6, 6);
        const receipt = await receive(bought, 6);
        expect(await reservedFor(south)).toBe(6);
        if (reopened) await room.did('sales', 'reopen', order);
        await room.reversed('purchase', receipt);
        expect(await room.onHand()).toEqual({});
        expect(await line(south)).toMatchObject({ reserved: 0, open: 6 });
        expect(await room.line('purchase', bought)).toMatchObject({ open: 6 });
      }
    });

    it('a reversed receipt gives back only what it needs, and nothing of what others hold', async () => {
      await room.desks(2);
      const { line: south, bought } = await boughtFor(6, 6, { reserve_stock: 'by_hand' });
      const receipt = await receive(bought, 6);
      expect(await room.free('DESK')).toBe(2);
      const north = await room.sold(1);
      // 8 on hand, 6 and 1 reserved. Without the 6 there are 2, one of them for NORTH.
      await room.reversed('purchase', receipt);
      expect([await reservedFor(south), await reservedFor(north.line)]).toEqual([1, 1]);
      expect(await room.free('DESK')).toBe(0);
    });
  });
});
