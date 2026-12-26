import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { countroom } from '../../counts/countroom';
import { day, UNITS } from '../../fixtures/stock-company';
import { openReturns, type Returnsroom } from './acts';

/** The examples of returns: rules 38 to 40, 42 and 45 of docs/stages/02/design.md, through the app as the role that does the work. */
describe('Returns', () => {
  let room: Returnsroom;
  beforeAll(async () => {
    room = await openReturns();
  });
  afterAll(() => room?.close());
  beforeEach(() => room.start());
  afterEach(async () => {
    await room.addsUp();
    await room.ordersAddUp();
  });
  const line = (id: string) => room.line('sales', id);
  const onHand = async () => (await room.onHand())['DESK MAIN'] ?? 0;
  /** An order of NORTH for 10 DESK that is confirmed and delivered. */
  const delivered = async (stock: number, quantity = 10) => {
    await room.desks(stock);
    const order = await room.sold(10);
    return { order, delivery: await room.delivered({ with: 'NORTH', lines: [{ for: order.line, quantity }] }) };
  };

  describe('from a customer', () => {
    it('EX-02-36 sent back', async () => {
      const { order, delivery } = await delivered(20);
      const back = await room.cameBack('sales', delivery, room.some(delivery, 2));
      expect(await line(order.line)).toMatchObject({ delivered: 10, returned: 2, to_replace: 0, open: 0, reserved: 0 });
      expect(await onHand()).toBe(12);
      expect((await room.ledger()).at(-1)).toMatchObject({
        quantity: 2, reason: 'returned_by_customer', source_object: 'erp_delivery', source_record: back.id, source_document_number: back.number,
      });
      expect(await room.goodsHead('sales', back)).toMatchObject({ kind: 'return', status: 'posted', posted_at: expect.anything() });
    });

    it('EX-02-37 sent back and replaced', async () => {
      const { order, delivery } = await delivered(20);
      await room.cameBack('sales', delivery, room.some(delivery, 2, true));
      expect(await line(order.line)).toMatchObject({ to_replace: 2, open: 2 });
      expect(await onHand()).toBe(12);
      await room.delivered({ with: 'NORTH', lines: [{ for: order.line, quantity: 2 }] });
      expect(await line(order.line)).toMatchObject({ delivered: 12, returned: 2, open: 0 });
      expect(await onHand()).toBe(10);
      expect(await room.triedBack('sales', delivery, room.some(delivery, 9))).toMatchObject({
        ok: false, code: 'MORE_THAN_MOVED', message: `Line 1: 9 DESK are too many. ${delivery.number} moved 10, and 2 of them have been returned already.`,
      });
      await room.cameBack('sales', delivery, room.some(delivery, 8));
      expect(await line(order.line)).toMatchObject({ delivered: 12, returned: 10, open: 0 });
      expect(await onHand()).toBe(18);
    });

    it('EX-02-38 reversing in the right order', async () => {
      const { order, delivery } = await delivered(20);
      const back = await room.cameBack('sales', delivery, room.some(delivery, 2, true));
      const replacement = await room.delivered({ with: 'NORTH', lines: [{ for: order.line, quantity: 2 }] });
      expect(await room.reverseGoods('sales', delivery)).toMatchObject({ ok: false, code: 'HAS_RETURN', message: expect.stringContaining(back.number) });
      expect(await room.reverseGoods('sales', back)).toMatchObject({
        ok: false, code: 'MORE_THAN_ORDERED',
        message: `Line 1: without this return ${order.number} would have 12 DESK, and it may have at most 10. Reverse the document that brought the replacement first. If there is none, the order asks for less now and has to be changed.`,
      });
      await room.reversed('sales', replacement);
      expect([await onHand(), (await line(order.line)).open]).toEqual([12, 2]);
      const reversal = await room.reversed('sales', back);
      expect(await onHand()).toBe(10);
      expect(await line(order.line)).toMatchObject({ delivered: 10, returned: 0, to_replace: 0, open: 0 });
      expect(await room.goodsHead('sales', reversal)).toMatchObject({ kind: 'return', status: 'reversal', reverses: back.id });
      expect(await room.goodsHead('sales', back)).toMatchObject({ status: 'reversed' });
      await room.reversed('sales', delivery);
      expect(await onHand()).toBe(20);
      expect(await line(order.line)).toMatchObject({ delivered: 0, open: 10 });
    });

    it('EX-02-39 a batch comes back', async () => {
      await room.batch('GLUE', 'L1', day(30));
      await room.receive('MAIN', [{ item: 'GLUE', batch: 'L1', quantity: 8 }]);
      const { lines: [glue] } = await room.confirmed('sales', { with: 'NORTH', lines: [{ item: 'GLUE', quantity: 2, unit: UNITS.pail }] });
      const delivery = await room.delivered({ with: 'NORTH', lines: [{ for: glue, quantity: 2, unit: UNITS.pail, batch: 'L1' }] });
      expect(await line(glue)).toMatchObject({ delivered: 5 });
      await room.cameBack('sales', delivery, { lines: [{ of: delivery.lines[0], quantity: 3, unit: UNITS.kilogram }] });
      expect(await room.onHand()).toEqual({ 'GLUE L1 MAIN': 6 });
      expect(await room.triedBack('sales', delivery, { lines: [{ of: delivery.lines[0], quantity: 1, unit: UNITS.pail }] })).toMatchObject({
        ok: false, code: 'MORE_THAN_MOVED', message: `Line 1: 2.500 GLUE are too many. ${delivery.number} moved 5.000, and 3.000 of them have been returned already.`,
      });
    });

    it('EX-02-41 reversing on a closed order', async () => {
      const { order, delivery } = await delivered(10, 7);
      // Return is pressed while there is something to return, and the delivery is reversed before the draft is posted.
      const draft = await room.draftReturn('sales', delivery, room.some(delivery, 1, true));
      await room.did('sales', 'close', order);
      await room.reversed('sales', delivery);
      expect(await line(order.line)).toMatchObject({ delivered: 0, open: 0 });
      expect(await onHand()).toBe(10);
      expect(await room.postGoods('sales', draft)).toMatchObject({ ok: false, code: 'NOTHING_TO_RETURN' });
      expect(await room.pressReturn('sales', delivery)).toMatchObject({ ok: false, code: 'NOTHING_TO_RETURN' });
    });

    it('EX-02-68 lower than what was delivered', async () => {
      const { order, delivery } = await delivered(20);
      await room.cameBack('sales', delivery, room.some(delivery, 4));
      await room.did('sales', 'reopen', order);
      await room.edit('sales', order.line, { quantity: 6 });
      expect(await room.act('sales', 'confirm', order)).toMatchObject({ ok: false, code: 'LESS_THAN_DELIVERED' });
      await room.edit('sales', order.line, { quantity: 10 });
      await room.did('sales', 'confirm', order);
      expect(await line(order.line)).toMatchObject({ ordered: 10, returned: 4, open: 0 });
    });

    it('EX-02-70 nothing comes back for a reopened order', async () => {
      const { order, delivery } = await delivered(10, 2);
      await room.did('sales', 'reopen', order);
      expect(await room.triedBack('sales', delivery, room.some(delivery, 1))).toMatchObject({ ok: false, code: 'ORDER_NOT_READY', message: expect.stringContaining(order.number) });
      expect(await line(order.line)).toMatchObject({ delivered: 2, returned: 0 });
    });

    it('EX-02-71 a return on a closed order', async () => {
      await room.desks(10);
      const order = await room.sold(10, { order_date: day(-5) });
      const delivery = await room.delivered({ with: 'NORTH', lines: [{ for: order.line, quantity: 7 }] });
      await room.did('sales', 'close', order);
      expect(await room.triedBack('sales', delivery, room.some(delivery, 1, true))).toMatchObject({ ok: false, code: 'NO_REPLACEMENT', message: expect.stringContaining(order.number) });
      expect(await room.triedBack('sales', delivery, { ...room.some(delivery, 1), date: day(-1) })).toMatchObject({ ok: false, code: 'RETURNED_TOO_EARLY', message: expect.stringContaining(delivery.number) });
      await room.cameBack('sales', delivery, { ...room.some(delivery, 1), warehouse: 'SHOP' });
      expect(await line(order.line)).toMatchObject({ delivered: 7, returned: 1, open: 0 });
      expect(await room.onHand()).toEqual({ 'DESK MAIN': 3, 'DESK SHOP': 1 });
    });

    it('EX-02-72 a service is not returned', async () => {
      await room.desks(5);
      const { lines } = await room.confirmed('sales', { with: 'NORTH', lines: [{ item: 'DESK', quantity: 2 }, { item: 'ASSEMBLY', quantity: 3.5 }] });
      const delivery = await room.delivered({ with: 'NORTH', lines: [{ for: lines[0], quantity: 2 }, { for: lines[1], quantity: 3.5 }] });
      const draft = await room.draftReturn('sales', delivery);
      // Return leaves the service out. A line that names it all the same is refused by Post.
      expect(await room.goodsLines('sales', draft)).toMatchObject([{ order_line: lines[0], quantity: 2 }]);
      const [service] = await room.rows('erp_delivery_line', { id: delivery.lines[1] });
      await room.stack.seed('erp_delivery_line', [{
        delivery: draft.id, line_number: 2, order_line: lines[1], sales_order: service.sales_order, document_status: 'draft', returned_line: service.id, item: service.item, quantity: 1, unit: service.unit, base_unit: service.base_unit,
      }]);
      expect(await room.postGoods('sales', draft)).toMatchObject({ ok: false, code: 'SERVICE_NOT_RETURNED', message: expect.stringContaining('ASSEMBLY') });
      await room.reversed('sales', delivery);
      expect(await line(lines[0])).toMatchObject({ delivered: 0, open: 2, reserved: 0 });
      expect(await line(lines[1])).toMatchObject({ delivered: 0, open: 3.5 });
      expect(await room.quantities()).toEqual([5, -2, 2]);
    });

    it('EX-02-85 a lower quantity while a replacement is owed', async () => {
      const { order, delivery } = await delivered(20);
      const back = await room.cameBack('sales', delivery, room.some(delivery, 2, true));
      await room.did('sales', 'reopen', order);
      await room.edit('sales', order.line, { quantity: 8 });
      await room.did('sales', 'confirm', order);
      expect(await line(order.line)).toMatchObject({ ordered: 8, open: 0, to_replace: 2 });
      expect(await room.reverseGoods('sales', back)).toMatchObject({
        ok: false, code: 'MORE_THAN_ORDERED',
        message: `Line 1: without this return ${order.number} would have 10 DESK, and it may have at most 8. Reverse the document that brought the replacement first. If there is none, the order asks for less now and has to be changed.`,
      });
      await room.did('sales', 'reopen', order);
      await room.edit('sales', order.line, { quantity: 7 });
      expect(await room.act('sales', 'confirm', order)).toMatchObject({ ok: false, code: 'LESS_THAN_DELIVERED' });
    });

    it('EX-02-87 a returned piece that others have reserved', async () => {
      const { order, delivery } = await delivered(20);
      const back = await room.cameBack('sales', delivery, room.some(delivery, 2, true));
      const south = await room.sold(12, { with: 'SOUTH' });
      expect(await line(south.line)).toMatchObject({ reserved: 12 });
      expect(await room.reverseGoods('sales', back)).toMatchObject({ ok: false, code: 'RESERVED_FOR_OTHERS', message: expect.stringContaining(south.number) });
      await room.did('sales', 'release', south);
      await room.reversed('sales', back);
      expect([await onHand(), (await line(order.line)).open, await room.free('DESK')]).toEqual([10, 0, 10]);
    });

    it('EX-02-89 closed while a replacement is owed', async () => {
      const { order, delivery } = await delivered(12);
      await room.cameBack('sales', delivery, room.some(delivery, 2, true));
      expect(await line(order.line)).toMatchObject({ open: 2 });
      await room.did('sales', 'close', order);
      expect(await line(order.line)).toMatchObject({ open: 0 });
      await room.did('sales', 'reopen', order);
      expect(await line(order.line)).toMatchObject({ open: 2 });
      await room.did('sales', 'confirm', order);
      expect(await line(order.line)).toMatchObject({ reserved: 2 });
      expect(await room.head('sales', order)).toMatchObject({ revision: 2 });
      expect([await onHand(), await room.free('DESK')]).toEqual([4, 2]);
    });

    it('EX-02-99 an item that is no longer sold', async () => {
      await room.desks(1);
      const order = await room.sold(1);
      const delivery = await room.delivered({ with: 'NORTH', lines: [{ for: order.line, quantity: 1 }] });
      const purchase = await room.confirmed('purchase', { with: 'MILL', lines: [{ item: 'DESK', quantity: 2 }] });
      const active = (value: boolean) => room.call('masterData', 'PATCH', `/data/erp_item/${room.idOf('DESK')}`, { active: value });
      expect(await active(false)).toMatchObject({ ok: true });
      try {
        await room.cameBack('sales', delivery, room.some(delivery, 1));
        await room.received({ with: 'MILL', lines: [{ for: purchase.lines[0], quantity: 2 }] });
        expect(await room.move({ type: 'receipt', to: 'MAIN', lines: [{ item: 'DESK', quantity: 1 }] })).toMatchObject({ ok: false, code: 'ITEM_INACTIVE' });
        const another = await room.draftOrder('purchase', { with: 'MILL', lines: [{ item: 'DESK', quantity: 1 }] });
        expect(await room.act('purchase', 'confirm', another)).toMatchObject({ ok: false, code: 'ORDERED_ITEM_INACTIVE' });
        expect(await onHand()).toBe(3);
      } finally {
        await active(true);
      }
    });

    it('EX-02-104 what was delivered in all', async () => {
      await room.desks(10);
      const order = await room.sold(5);
      const send = (quantity: number) => room.delivered({ with: 'NORTH', lines: [{ for: order.line, quantity }] });
      const first = await send(5);
      const reversal = await room.reversed('sales', first);
      const second = await send(3);
      const back = await room.cameBack('sales', second, room.some(second, 1));
      const heads = await Promise.all([first, reversal, second, back].map((document) => room.goodsHead('sales', document as { id: string })));
      expect(heads.map(({ status }) => status)).toEqual(['reversed', 'reversal', 'posted', 'posted']);
      expect(await line(order.line)).toMatchObject({ delivered: 3, returned: 1, open: 2 });
      expect(await onHand()).toBe(8);
    });
  });

  describe('to a supplier', () => {
    const receive = (line: string, quantity: number) => room.received({ with: 'MILL', lines: [{ for: line, quantity }] });
    const reservedFor = async (id: string) => (await line(id)).reserved;
    /** SOUTH's order for a number of DESK, and a receipt of all of them on a purchase order that names its line. */
    const boughtForSouth = async (quantity: number) => {
      const south = await room.sold(quantity, { with: 'SOUTH' });
      const purchase = await room.confirmed('purchase', { with: 'MILL', lines: [{ item: 'DESK', quantity, sales_order_line: south.line }] });
      return { south, purchase, bought: purchase.lines[0], receipt: await receive(purchase.lines[0], quantity) };
    };

    it('EX-02-40 sent back to the supplier', async () => {
      const { lines: [bought] } = await room.confirmed('purchase', { with: 'MILL', lines: [{ item: 'DESK', quantity: 10 }] });
      const receipt = await receive(bought, 10);
      const order = await room.sold(8);
      expect(await room.triedBack('purchase', receipt, room.some(receipt, 5))).toMatchObject({ ok: false, code: 'RESERVED_FOR_OTHERS', message: expect.stringContaining(order.number) });
      await room.cameBack('purchase', receipt, room.some(receipt, 2));
      expect(await onHand()).toBe(8);
      expect(await room.line('purchase', bought)).toMatchObject({ delivered: 10, returned: 2, open: 0 });
      expect((await room.ledger()).at(-1)).toMatchObject({ quantity: -2, reason: 'returned_to_supplier', source_object: 'erp_purchase_receipt' });
    });

    it('EX-02-92 goods bought for an order go back', async () => {
      for (const extra of [0, 2]) {
        await room.start();
        if (extra) await room.desks(extra);
        // Case B has 2 DESK that nobody asked for, so the order must not take them before its goods come.
        const south = await room.confirmed('sales', { with: 'SOUTH', lines: [{ item: 'DESK', quantity: 6 }] });
        const { lines: [bought] } = await room.confirmed('purchase', { with: 'MILL', lines: [{ item: 'DESK', quantity: 6, sales_order_line: south.lines[0] }] });
        const now = async () => [await onHand(), await reservedFor(south.lines[0]), await room.free('DESK')];
        const receipt = await receive(bought, 6);
        expect(await now()).toEqual([6 + extra, 6, extra]);
        await room.cameBack('purchase', receipt, room.some(receipt, 2, true));
        expect(await now()).toEqual([4 + extra, 4 + extra, 0]);
        await receive(bought, 2);
        expect(await now()).toEqual([6 + extra, 6, extra]);
        expect(await room.head('sales', south)).toMatchObject({ reserve_stock: 'when_confirmed' });
      }
    });

    it('EX-02-107 no more than what goes back', async () => {
      const south = await room.sold(7, { with: 'SOUTH' });
      const { lines } = await room.confirmed('purchase', { with: 'MILL', lines: [{ item: 'DESK', quantity: 7, sales_order_line: south.line }, { item: 'DESK', quantity: 3 }] });
      const receipt = await room.received({ with: 'MILL', lines: [{ for: lines[0], quantity: 7 }, { for: lines[1], quantity: 3 }] });
      const north = await room.sold(3);
      const now = async () => [await onHand(), await reservedFor(south.line), await reservedFor(north.line), await room.free('DESK')];
      expect(await now()).toEqual([10, 7, 3, 0]);
      expect(await room.triedBack('purchase', receipt, { lines: [{ of: receipt.lines[0], quantity: 1 }, { of: receipt.lines[1], quantity: 3 }] })).toMatchObject({ ok: false, code: 'RESERVED_FOR_OTHERS' });
      await room.cameBack('purchase', receipt, { lines: [{ of: receipt.lines[0], quantity: 1 }] });
      expect(await now()).toEqual([9, 6, 3, 0]);
    });

    it('EX-02-108 goods go back while too much is reserved', async () => {
      const { south, bought, receipt } = await boughtForSouth(6);
      await room.desks(4);
      const north = await room.sold(4);
      const counts = countroom(room);
      const count = await counts.startCount();
      await counts.add(count.id, 'DESK', 7);
      expect(await counts.postCount(count.id)).toMatchObject({ ok: true });
      const now = async () => [await onHand(), await reservedFor(south.line), await reservedFor(north.line), await room.free('DESK')];
      expect(await now()).toEqual([7, 6, 4, -3]);
      await room.cameBack('purchase', receipt, room.some(receipt, 2, true));
      expect(await now()).toEqual([5, 4, 4, -3]);
      await receive(bought, 2);
      expect(await now()).toEqual([7, 6, 4, -3]);
    });

    it('EX-02-109 the order is reopened', async () => {
      const { south, receipt } = await boughtForSouth(6);
      await room.did('sales', 'reopen', south);
      await room.cameBack('purchase', receipt, room.some(receipt, 2));
      expect([await onHand(), await reservedFor(south.line)]).toEqual([4, 4]);
    });

    it('EX-02-110 the goods did not go back after all', async () => {
      const { south, receipt } = await boughtForSouth(6);
      const back = await room.cameBack('purchase', receipt, room.some(receipt, 2));
      expect([await onHand(), await reservedFor(south.line)]).toEqual([4, 4]);
      await room.reversed('purchase', back);
      const north = await room.sold(2);
      expect([await onHand(), await reservedFor(south.line), await room.free('DESK'), await reservedFor(north.line)]).toEqual([6, 6, 0, 0]);
    });

    it.each(['expired', 'still good'])('EX-02-119 an expired batch goes back with a good one: L1 is %s', async (l1) => {
      for (const batch of ['L1', 'L2']) await room.batch('GLUE', batch, day(30));
      const { lines: [south] } = await room.confirmed('sales', { with: 'SOUTH', lines: [{ item: 'GLUE', quantity: 3 }] });
      const { lines } = await room.confirmed('purchase', { with: 'PAINTCO', lines: [{ item: 'GLUE', quantity: 3, sales_order_line: south }, { item: 'GLUE', quantity: 3 }] });
      const receipt = await room.received({ with: 'PAINTCO', lines: [{ for: lines[0], quantity: 3, batch: 'L1' }, { for: lines[1], quantity: 3, batch: 'L2' }] });
      expect([await reservedFor(south), await room.free('GLUE')]).toEqual([3, 3]);
      if (l1 === 'expired') {
        await room.expires('L1', day(-1));
        // Only the 3 of L2 can be used now, and they are reserved. `free` of the tests does not look at the expiry.
        expect(await room.onHand()).toEqual({ 'GLUE L1 MAIN': 3, 'GLUE L2 MAIN': 3 });
        expect(await reservedFor(south)).toBe(3);
        expect(await room.triedBack('purchase', receipt)).toMatchObject({ ok: false, code: 'RESERVED_FOR_OTHERS' });
        await room.cameBack('purchase', receipt, { lines: [{ of: receipt.lines[0] }] });
        expect(await room.onHand()).toEqual({ 'GLUE L2 MAIN': 3 });
        expect([await reservedFor(south), await room.free('GLUE')]).toEqual([3, 0]);
      } else {
        await room.cameBack('purchase', receipt);
        expect(await room.onHand()).toEqual({});
        expect(await reservedFor(south)).toBe(0);
      }
    });
  });
});
