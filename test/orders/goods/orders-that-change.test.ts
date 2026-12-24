import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { countroom } from '../../counts/countroom';
import { day, UNITS } from '../../fixtures/stock-company';
import { openGoods, type Goodsroom } from './acts';

/**
 * Goods of an order that is reopened, closed or cancelled, and reversing: rules 30 to 34 and 40 of docs/stages/02/design.md, and rule 22a for goods that
 * were counted in between.
 */
describe('Receipts and deliveries of orders that change', () => {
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

  describe('of an order that changes', () => {
    it('EX-02-30 a lower quantity', async () => {
      await room.desks(10);
      const order = await room.sold(10);
      expect(await room.deliver(order.line, 4)).toMatchObject({ ok: true });
      const draft = await room.draftGoods('sales', { with: 'NORTH', lines: [{ for: order.line, quantity: 2 }] });
      await room.did('sales', 'reopen', order);
      expect(await line(order.line)).toMatchObject({ ordered: 10, open: 6, reserved: 6 });
      expect(await room.postGoods('sales', draft)).toMatchObject({
        ok: false, message: `Line 1: ${order.number} is being changed. ${draft.number} can be posted once the order is confirmed again.`,
      });
      await room.edit('sales', order.line, { quantity: 3 });
      expect(await room.act('sales', 'confirm', order)).toMatchObject({ ok: false, code: 'LESS_THAN_DELIVERED' });
      await room.edit('sales', order.line, { quantity: 7 });
      await room.did('sales', 'confirm', order);
      expect(await line(order.line)).toMatchObject({ ordered: 7, open: 3, reserved: 3 });
      expect(await room.free('DESK')).toBe(3);
      expect(await room.head('sales', order)).toMatchObject({ revision: 2 });
    });

    it('EX-02-32 lines of a reopened order', async () => {
      await room.receive('MAIN', [{ item: 'DESK', quantity: 10 }, { item: 'SCREW', quantity: 100 }]);
      const order = await room.confirmed('sales', { with: 'NORTH', lines: [{ item: 'DESK', quantity: 4 }, { item: 'SCREW', quantity: 50 }] });
      const [desk, screws] = order.lines;
      expect(await room.deliver(desk, 1)).toMatchObject({ ok: true });
      await room.did('sales', 'reopen', order);
      const remove = (id: string) => room.call('sales', 'DELETE', `/data/erp_sales_order_line/${id}`);
      expect(await remove(desk)).toMatchObject({ ok: false });
      expect(await room.call('sales', 'PATCH', `/data/erp_sales_order_line/${screws}`, { item: room.idOf('OIL') })).toMatchObject({ ok: false });
      expect(await remove(screws)).toMatchObject({ ok: true });
      await room.did('sales', 'confirm', order);
      expect(await room.free('SCREW')).toBe(100);
      expect(await line(desk)).toMatchObject({ ordered: 4, open: 3, reserved: 3 });
    });

    it('EX-02-34 cancelling', async () => {
      await room.desks(10);
      const order = await room.sold(5);
      const delivery = await room.delivered({ with: 'NORTH', lines: [{ for: order.line, quantity: 2 }] });
      expect(await room.act('sales', 'cancel', order)).toMatchObject({ ok: false, code: 'ORDER_HAS_MOVED' });
      const { id, delivery_number } = await room.reversed('sales', delivery);
      expect(await line(order.line)).toMatchObject({ delivered: 0, open: 5, reserved: 3 });
      expect(await room.onHand()).toEqual({ 'DESK MAIN': 10 });
      expect(await room.head('sales', order)).toMatchObject({ delivered: 'nothing' });
      expect(await room.goodsHead('sales', delivery)).toMatchObject({ status: 'reversed' });
      const reversal = await room.goodsHead('sales', { id });
      expect(reversal).toMatchObject({ status: 'reversal', reverses: delivery.id, delivery_number, customer: room.idOf('NORTH'), warehouse: room.idOf('MAIN'), posted_at: expect.anything() });
      expect(await room.goodsLines('sales', { id })).toEqual([
        { line_number: 1, order_line: order.line, batch: null, quantity: 2, unit: UNITS.piece, base_quantity: 2, base_units_per_unit: 1 },
      ]);
      const ledger = await room.ledger();
      const [went] = ledger.filter(({ source_record }) => source_record === delivery.id);
      expect(ledger.filter(({ source_record }) => source_record === id)).toMatchObject([{ quantity: 2, reverses: went.id, reason: 'sale', source_document_number: delivery_number }]);
      await room.did('sales', 'cancel', order);
      expect(await line(order.line)).toMatchObject({ open: 0, reserved: 0 });
      expect(await room.free('DESK')).toBe(10);
      expect(await room.act('sales', 'reopen', order)).toMatchObject({ ok: false });
    });

    it('EX-02-41 reversing on a closed order', async () => {
      await room.desks(10);
      const order = await room.sold(10);
      const delivery = await room.delivered({ with: 'NORTH', lines: [{ for: order.line, quantity: 7 }] });
      await room.did('sales', 'close', order);
      await room.reversed('sales', delivery);
      expect(await line(order.line)).toMatchObject({ delivered: 0, open: 0, reserved: 0 });
      expect(await room.onHand()).toEqual({ 'DESK MAIN': 10 });
    });

    it('EX-02-70 nothing is posted for a reopened or cancelled order', async () => {
      await room.desks(10);
      const order = await room.sold(5);
      const delivery = await room.delivered({ with: 'NORTH', lines: [{ for: order.line, quantity: 2 }] });
      await room.did('sales', 'reopen', order);
      expect(await room.reverseGoods('sales', delivery)).toMatchObject({
        ok: false, message: `Line 1: ${order.number} is being changed. ${delivery.number} can be reversed once the order is confirmed again.`,
      });
      const other = await room.sold(1);
      const draft = await room.draftGoods('sales', { with: 'NORTH', lines: [{ for: other.line, quantity: 1 }] });
      await room.did('sales', 'cancel', other);
      expect(await room.postGoods('sales', draft)).toMatchObject({ ok: false, message: `Line 1: ${other.number} is cancelled. Delete the line.` });
      const [never, closed] = [await room.draftOrder('sales', { with: 'NORTH', lines: [{ item: 'DESK', quantity: 1 }] }), await room.sold(1)];
      expect(await room.deliver(never.lines[0], 1)).toMatchObject({ ok: false, message: expect.stringMatching(/ has not been confirmed yet\. Confirm it, then post DL-\d{6}\.$/) });
      await room.did('sales', 'close', closed);
      expect(await room.deliver(closed.line, 1)).toMatchObject({ ok: false, message: expect.stringMatching(/ is closed\. Reopen and confirm it, then post DL-\d{6}\.$/) });
    });

    it('EX-02-96 a line that cannot be deleted, and 111 a line at zero stays confirmed', async () => {
      await room.receive('MAIN', [{ item: 'DESK', quantity: 10 }, { item: 'SCREW', quantity: 3 }]);
      const order = await room.confirmed('sales', { with: 'NORTH', lines: [{ item: 'DESK', quantity: 5 }, { item: 'SCREW', quantity: 3 }] });
      const [desk, screws] = order.lines;
      await room.reversed('sales', await room.delivered({ with: 'NORTH', lines: [{ for: screws, quantity: 3 }] }));
      await room.did('sales', 'reopen', order);
      expect(await room.call('sales', 'DELETE', `/data/erp_sales_order_line/${screws}`)).toMatchObject({ ok: false });
      await room.edit('sales', screws, { quantity: 0 });
      await room.did('sales', 'confirm', order);
      expect(await room.head('sales', order)).toMatchObject({ revision: 2 });
      expect([await line(screws), await line(desk)]).toMatchObject([{ open: 0, reserved: 0 }, { open: 5, reserved: 5 }]);
      expect(await room.free('SCREW')).toBe(3);

      await room.did('sales', 'reopen', order);
      expect(await room.call('sales', 'PATCH', `/data/erp_sales_order_line/${screws}`, { item: room.idOf('OIL') })).toMatchObject({ ok: false });
      await room.edit('sales', desk, { quantity: 4 });
      await room.did('sales', 'confirm', order);
      expect(await room.head('sales', order)).toMatchObject({ revision: 3 });
      expect([await line(desk), await line(screws)]).toMatchObject([{ open: 4, reserved: 4 }, { open: 0 }]);
      expect(await room.free('DESK')).toBe(6);
    });
  });

  describe('and counts', () => {
    /** Counts DESK in MAIN and posts the count. */
    const counted = async (quantity: number) => {
      const counts = countroom(room);
      const count = await counts.startCount();
      await counts.add(count.id, 'DESK', quantity);
      expect(await counts.postCount(count.id)).toMatchObject({ ok: true });
      return count.number;
    };

    it('EX-02-50 a count and a reversed delivery', async () => {
      await room.desks(10);
      const order = await room.sold(3);
      const delivery = await room.delivered({ with: 'NORTH', lines: [{ for: order.line, quantity: 3 }] });
      const counts = countroom(room);
      const count = await counts.startCount();
      await counts.add(count.id, 'DESK', 7);
      await room.reversed('sales', delivery);
      expect(await counts.postCount(count.id)).toMatchObject({ ok: false, message: expect.stringContaining('DESK') });
      expect(await room.onHand()).toEqual({ 'DESK MAIN': 10 });
    });

    it('EX-02-105 a count that is overtaken', async () => {
      const start = async (others: Record<string, unknown> = {}) => {
        await room.start();
        await room.receive('MAIN', [{ item: 'DESK', quantity: 10 }], { date: day(-5) });
        return room.sold(3, others);
      };
      const a = await start();
      const delivery = await room.delivered({ with: 'NORTH', lines: [{ for: a.line, quantity: 3 }] });
      const overtaken = await counted(7);
      expect(await room.reversed('sales', delivery)).toMatchObject({ outcome: 'count_again', count_again: expect.stringContaining(`(${overtaken})`) });
      expect([await room.onHand(), await room.toCountAgain()]).toEqual([{ 'DESK MAIN': 10 }, { 'DESK MAIN': overtaken }]);
      for (const [date, marked] of [[day(-1), true], [day(), false]] as const) {
        const order = await start({ order_date: day(-2) });
        const count = await counted(10);
        const answer = await room.deliver(order.line, 2, { date });
        expect(answer).toMatchObject({ ok: true, ...(marked ? { data: { outcome: 'count_again' } } : {}) });
        expect([await room.onHand(), await room.toCountAgain()], date).toEqual([{ 'DESK MAIN': 8 }, marked ? { 'DESK MAIN': count } : {}]);
      }
    });
  });
});
