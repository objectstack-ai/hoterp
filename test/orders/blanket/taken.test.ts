import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { ownerOf } from '../../restored/bin';
import { openBlanketroom, type Blanketroom } from './acts';

/** What orders take of a blanket order: rules 322, 325 and 326 of docs/stages/07/design.md, through the app as the role that does the work. */
describe('What is taken of a blanket order', () => {
  let room: Blanketroom;
  beforeAll(async () => {
    room = await openBlanketroom();
  });
  afterAll(() => room?.close());
  beforeEach(() => room.start());
  afterEach(async () => {
    await room.addsUp();
    await room.ordersAddUp();
  });
  const REFUSED = { ok: false, status: 409, code: 'BLANKET_NOT_ENOUGH' };
  const refused = (words: string) => ({ ...REFUSED, message: expect.stringContaining(words) });
  const deliver = (order: { lines: string[] }, quantity: number) => room.delivered({ with: 'NORTH', lines: [{ for: order.lines[0], quantity }] });
  const headOf = async (id: string) => (await room.rows('erp_sales_order', { id }))[0];

  it('EX-07-21 the whole way', async () => {
    const ba = await room.ba();
    const first = await room.ordered(30);
    expect(await room.costs('sales', first.lines[0])).toMatchObject({ price: 90, from: ba.lines[0] });
    expect(await room.state('sales', ba)).toEqual({ agreed: 100, taken: 30, left: 70 });
    await deliver(first, 20);
    const bill = await room.draftSalesBill({ lines: [{ order_line: first.lines[0], quantity: 20, price: 90 }] });
    expect(await room.press('erp_sales_bill', 'erp_post_sales_bill', bill.id, 'accounts')).toMatchObject({ ok: true });
    expect(await room.state('sales', ba)).toEqual({ agreed: 100, taken: 30, left: 70 });
    const second = await room.ordered(25);
    expect(await room.costs('sales', second.lines[0])).toMatchObject({ price: 90 });
    expect(await room.state('sales', ba)).toEqual({ agreed: 100, taken: 55, left: 45 });
  });

  it('EX-07-22 more than agreed', async () => {
    const ba = await room.ba();
    await room.ordered(55);
    const order = await room.typed('sales', { with: 'NORTH', lines: [{ item: 'DESK', quantity: 60 }] });
    expect(await room.act('sales', 'confirm', order)).toMatchObject(refused(`Line 1: ${ba.number} has 45 DESK left of the 100 agreed, and the order would take 60 more.`));
    await room.change('sales', order.lines[0], { quantity: 45 });
    const added = await room.addOrderLine('sales', order.id, { item: 'DESK', quantity: 15, price: null });
    const { id } = added.data.record ?? added.data;
    expect(await room.costs('sales', id)).toEqual({ price: 120, discount: 0, amount: 1800, from: null });
    await room.did('sales', 'confirm', order);
    expect(await room.costs('sales', order.lines[0])).toMatchObject({ price: 90, amount: 4050 });
    expect(Number((await headOf(order.id)).total)).toBe(5850);
    expect(await room.state('sales', ba)).toMatchObject({ left: 0 });
  });

  it('one piece more than is left is refused, and exactly what is left is confirmed', async () => {
    const ba = await room.ba();
    await room.ordered(90);
    const order = await room.typed('sales', { with: 'NORTH', lines: [{ item: 'DESK', quantity: 11 }] });
    expect(await room.act('sales', 'confirm', order)).toMatchObject(refused(`Line 1: ${ba.number} has 10 DESK left of the 100 agreed, and the order would take 11 more.`));
    expect(await room.again('sales', order, 10)).toMatchObject({ ok: true });
    expect(await room.state('sales', ba)).toEqual({ agreed: 100, taken: 100, left: 0 });
  });

  it('what a reopened order takes already is not asked for once more by a new line beside it', async () => {
    // 100 agreed less 60 taken leaves 40.
    const ba = await room.ba();
    const order = await room.ordered(60);
    await room.did('sales', 'reopen', order);
    const added = await room.addOrderLine('sales', order.id, { item: 'DESK', quantity: 10, price: null });
    const { id } = added.data.record ?? added.data;
    expect(await room.costs('sales', id)).toMatchObject({ price: 90, amount: 900, from: ba.lines[0] });
    await room.did('sales', 'confirm', order);
    expect(await room.state('sales', ba)).toEqual({ agreed: 100, taken: 70, left: 30 });
  });

  it('EX-07-23 two lines of one order count together', async () => {
    const ba = await room.ba();
    await room.ordered(55);
    const order = await room.typed('sales', { with: 'NORTH', lines: [{ item: 'DESK', quantity: 30 }, { item: 'DESK', quantity: 20 }] });
    expect((await room.costs('sales', order.lines[1])).from).toBe(ba.lines[0]);
    expect(await room.act('sales', 'confirm', order)).toMatchObject(refused(`Line 1, 2: ${ba.number} has 45 DESK left of the 100 agreed, and the order would take 50 more.`));
  });

  it('EX-07-24 an order is changed', async () => {
    const ba = await room.ba();
    const first = await room.ordered(60);
    await room.ordered(40);
    expect(await room.state('sales', ba)).toMatchObject({ taken: 100, left: 0 });
    expect(await room.again('sales', first, 70)).toMatchObject(refused('has 0 DESK left of the 100 agreed, and the order would take 10 more.'));
    expect(await room.state('sales', ba)).toMatchObject({ taken: 100 });
    expect(await room.again('sales', first, 50)).toMatchObject({ ok: true });
    expect(await room.state('sales', ba)).toMatchObject({ taken: 90, left: 10 });
  });

  it('EX-07-25 closed with a part delivered', async () => {
    const ba = await room.ba();
    const first = await room.ordered(60);
    await deliver(first, 20);
    await room.did('sales', 'close', first);
    expect(await room.state('sales', ba)).toMatchObject({ taken: 20, left: 80 });
    await room.ordered(75);
    expect(await room.state('sales', ba)).toMatchObject({ taken: 95, left: 5 });
    expect(await room.again('sales', first)).toMatchObject(refused('has 5 DESK left of the 100 agreed, and the order would take 40 more.'));
  });

  it('EX-07-26 goods that come back', async () => {
    const ba = await room.ba();
    const order = await room.ordered(60);
    const delivery = await deliver(order, 60);
    await room.cameBack('sales', delivery, room.some(delivery, 5));
    expect(await room.state('sales', ba)).toMatchObject({ taken: 60 });
    await room.did('sales', 'close', order);
    expect(await room.state('sales', ba)).toMatchObject({ taken: 55 });
    await room.cameBack('sales', delivery, room.some(delivery, 3));
    expect(await room.state('sales', ba)).toMatchObject({ taken: 52, left: 48 });
  });

  it('goods that come back to be replaced are still taken when the order is confirmed again', async () => {
    // Rule 325: 60 ordered, less 5 returned that are all to be replaced.
    const ba = await room.ba();
    const order = await room.ordered(60);
    const delivery = await deliver(order, 60);
    await room.cameBack('sales', delivery, room.some(delivery, 5, true));
    expect(await room.again('sales', order)).toMatchObject({ ok: true });
    expect(await room.takes('sales', order.lines[0])).toBe(60);
    expect(await room.state('sales', ba)).toMatchObject({ taken: 60, left: 40 });
  });

  it('EX-07-27 cancelled', async () => {
    const ba = await room.ba();
    const order = await room.ordered(60);
    expect(await room.state('sales', ba)).toMatchObject({ taken: 60 });
    await room.did('sales', 'cancel', order);
    expect(await room.state('sales', ba)).toMatchObject({ taken: 0, left: 100 });
  });

  it('EX-07-40 lowering what is agreed', async () => {
    const ba = await room.ba();
    await room.ordered(30);
    await room.didBlanket('sales', 'reopen', ba);
    await room.changeBlanket('sales', ba, { line: { quantity: 25 } });
    expect(await room.pressBlanket('sales', 'confirm', ba)).toMatchObject({ code: 'LESS_THAN_TAKEN', message: 'Line 1: 25 DESK is less than the 30 that orders have taken already.' });
    await room.changeBlanket('sales', ba, { line: { quantity: 30 } });
    await room.didBlanket('sales', 'confirm', ba);
    expect(await room.state('sales', ba)).toEqual({ agreed: 30, taken: 30, left: 0 });
  });

  it('EX-07-44 delivered above the order', async () => {
    await room.mayExceed('sales', 'DESK', 10);
    const ba = await room.ba();
    const order = await room.ordered(100);
    await deliver(order, 104);
    expect(await room.state('sales', ba)).toMatchObject({ taken: 100 });
    await room.did('sales', 'close', order);
    expect(await room.state('sales', ba)).toEqual({ agreed: 100, taken: 104, left: 0 });
  });

  it('EX-07-47 closed after goods came back, and confirmed again', async () => {
    const ba = await room.ba();
    const first = await room.ordered(60);
    const delivery = await deliver(first, 60);
    await room.cameBack('sales', delivery, room.some(delivery, 5));
    await room.did('sales', 'close', first);
    expect(await room.state('sales', ba)).toMatchObject({ taken: 55 });
    await room.ordered(45);
    expect(await room.state('sales', ba)).toMatchObject({ taken: 100, left: 0 });
    await room.did('sales', 'reopen', first);
    await room.change('sales', first.lines[0], { price: 89 });
    await room.did('sales', 'confirm', first);
    expect(await room.takes('sales', first.lines[0])).toBe(55);
    expect(await room.state('sales', ba)).toMatchObject({ taken: 100 });
  });

  it('EX-07-48 a line that takes something is deleted', async () => {
    const ba = await room.ba();
    const order = await room.ordered(60, { lines: [{ item: 'DESK', quantity: 60, price: null }, { item: 'ASSEMBLY', quantity: 1, price: 55 }] });
    await room.did('sales', 'reopen', order);
    const remove = () => room.call('sales', 'DELETE', `/data/erp_sales_order_line/${order.lines[0]}`);
    expect(await remove()).toMatchObject({ ok: false, message: expect.stringContaining(`takes 60 DESK of ${ba.number}, so it is not deleted yet`) });
    expect(await room.state('sales', ba)).toMatchObject({ taken: 60 });
    expect(await room.again('sales', order, 0)).toMatchObject({ ok: true });
    expect(await room.state('sales', ba)).toMatchObject({ taken: 0 });
    await room.did('sales', 'reopen', order);
    expect(await remove()).toMatchObject({ ok: true });
  });

  it('EX-07-49 more taken than agreed, and the period moved', async () => {
    await room.mayExceed('sales', 'DESK', 10);
    const ba = await room.ba();
    const order = await room.ordered(100);
    await deliver(order, 104);
    await room.did('sales', 'close', order);
    await room.didBlanket('sales', 'reopen', ba);
    await room.changeBlanket('sales', ba, { valid_through: '2099-12-31' });
    await room.didBlanket('sales', 'confirm', ba);
    expect(await room.state('sales', ba)).toEqual({ agreed: 100, taken: 104, left: 0 });
    await room.didBlanket('sales', 'reopen', ba);
    await room.changeBlanket('sales', ba, { line: { quantity: 102 } });
    await room.didBlanket('sales', 'confirm', ba);
    expect(await room.state('sales', ba)).toEqual({ agreed: 102, taken: 104, left: 0 });
    await room.didBlanket('sales', 'reopen', ba);
    await room.changeBlanket('sales', ba, { line: { quantity: 101 } });
    expect(await room.pressBlanket('sales', 'confirm', ba)).toMatchObject({ code: 'LESS_THAN_TAKEN' });
  });

  it('its only line is set to 0 when nothing is taken of it, and it is confirmed so', async () => {
    const ba = await room.ba();
    await room.didBlanket('sales', 'reopen', ba);
    await room.changeBlanket('sales', ba, { line: { quantity: 0 } });
    await room.didBlanket('sales', 'confirm', ba);
    expect(await room.state('sales', ba)).toEqual({ agreed: 0, taken: 0, left: 0 });
  });

  it('EX-07-50 closed while orders name it', async () => {
    const ba = await room.ba();
    const first = await room.ordered(30);
    const draft = await room.typed('sales', { with: 'NORTH', lines: [{ item: 'DESK', quantity: 10 }] });
    await room.didBlanket('sales', 'close', ba);
    expect(await room.again('sales', first, 20)).toMatchObject({ ok: true });
    expect(await room.state('sales', ba)).toMatchObject({ taken: 20, left: 0 });
    expect(await room.act('sales', 'confirm', draft)).toMatchObject(refused(`Line 1: ${ba.number} is closed, so no more is taken from it.`));
    await room.didBlanket('sales', 'reopen', ba);
    expect(await room.pressBlanket('sales', 'cancel', ba)).toMatchObject({ code: 'BLANKET_HAS_TAKEN', message: `${ba.number} is not cancelled, because orders have taken 20 DESK of line 1. Close it instead.` });
  });

  it('EX-07-55 a return after closing is reversed', async () => {
    const ba = await room.ba();
    const first = await room.ordered(100);
    const delivery = await deliver(first, 100);
    await room.did('sales', 'close', first);
    expect(await room.state('sales', ba)).toMatchObject({ taken: 100 });
    const back = await room.cameBack('sales', delivery, room.some(delivery, 10));
    expect(await room.state('sales', ba)).toMatchObject({ taken: 90 });
    await room.ordered(10);
    expect(await room.state('sales', ba)).toMatchObject({ taken: 100 });
    await room.reversed('sales', back);
    expect(await room.state('sales', ba)).toEqual({ agreed: 100, taken: 110, left: 0 });
  });

  it('EX-07-58 everything comes back', async () => {
    await room.mayExceed('sales', 'DESK', 10);
    const ba = await room.ba();
    const order = await room.ordered(100);
    const delivery = await deliver(order, 104);
    await room.cameBack('sales', delivery);
    expect(await room.state('sales', ba)).toMatchObject({ taken: 100 });
    expect(await room.again('sales', order)).toMatchObject({ ok: true });
    expect(await room.state('sales', ba)).toMatchObject({ taken: 0, left: 100 });
  });

  it('EX-07-59 an order is closed while its blanket order is reopened', async () => {
    await room.mayExceed('sales', 'DESK', 10);
    const ba = await room.ba();
    const order = await room.ordered(100);
    await deliver(order, 104);
    await room.didBlanket('sales', 'reopen', ba);
    await room.did('sales', 'close', order);
    expect(await room.state('sales', ba)).toMatchObject({ taken: 104 });
    await room.didBlanket('sales', 'confirm', ba);
    expect(await room.state('sales', ba)).toEqual({ agreed: 100, taken: 104, left: 0 });
  });

  it('EX-07-53 and EX-07-60 given a blanket order later', async () => {
    const giveIt = async () => {
      const order = await room.ordered(30);
      expect(await room.costs('sales', order.lines[0])).toMatchObject({ price: 120, from: null });
      await deliver(order, 10);
      const ba = await room.ba();
      await room.did('sales', 'reopen', order);
      await room.change('sales', order.lines[0], { blanket_order_line: ba.lines[0] });
      return { order, ba };
    };
    const { order, ba } = await giveIt();
    await room.did('sales', 'confirm', order);
    expect(await room.costs('sales', order.lines[0])).toMatchObject({ price: 90, amount: 2700, from: ba.lines[0] });
    expect(await room.state('sales', ba)).toEqual({ agreed: 100, taken: 30, left: 70 });
    await room.did('sales', 'cancel', await room.ordered(1)); // nothing of it is left behind
    await room.didBlanket('sales', 'close', ba);

    const later = await giveIt();
    await room.did('sales', 'close', later.order);
    expect(await room.state('sales', later.ba)).toEqual({ agreed: 100, taken: 0, left: 100 });
    const bill = await room.press('erp_sales_order', 'erp_bill_sales_orders', later.order.id, 'accounts');
    expect(bill, JSON.stringify(bill)).toMatchObject({ ok: true });
    const lines = (await room.rows('erp_sales_bill_line')).filter((line) => line.order_line === later.order.lines[0]);
    expect(lines.map(({ quantity, price }) => [Number(quantity), Number(price)])).toEqual([[10, 120]]);
    await room.did('sales', 'reopen', later.order);
    await room.did('sales', 'confirm', later.order);
    expect(await room.costs('sales', later.order.lines[0])).toMatchObject({ price: 90 });
    expect(await room.state('sales', later.ba)).toEqual({ agreed: 100, taken: 30, left: 70 });
    expect(Number((await room.rows('erp_sales_bill_line', { id: lines[0].id }))[0].price)).toBe(120);
  });

  it('EX-07-181 a return is reversed on a confirmed order', async () => {
    const ba = await room.ba();
    const first = await room.ordered(100);
    const delivery = await deliver(first, 100);
    expect(await room.state('sales', ba)).toMatchObject({ taken: 100 });
    const back = await room.cameBack('sales', delivery, room.some(delivery, 20));
    expect(await room.again('sales', first)).toMatchObject({ ok: true });
    expect(await room.state('sales', ba)).toMatchObject({ taken: 80 });
    await room.ordered(20);
    expect(await room.state('sales', ba)).toMatchObject({ taken: 100 });
    await room.reversed('sales', back);
    expect(await room.state('sales', ba)).toEqual({ agreed: 100, taken: 120, left: 0 });
    expect(await room.again('sales', first)).toMatchObject({ ok: true });
    expect(await room.takes('sales', first.lines[0])).toBe(100);
    expect(await room.state('sales', ba)).toEqual({ agreed: 100, taken: 120, left: 0 });
  });

  it('one of two returns is reversed on a confirmed order, which takes no less for the other', async () => {
    // Rule 325: 100 less the 20 that are still back is 80, and the line takes 100 already.
    const ba = await room.ba();
    const order = await room.ordered(100);
    const delivery = await deliver(order, 100);
    await room.cameBack('sales', delivery, room.some(delivery, 20));
    const second = await room.cameBack('sales', delivery, room.some(delivery, 10));
    await room.reversed('sales', second);
    expect(await room.takes('sales', order.lines[0])).toBe(100);
    expect(await room.state('sales', ba)).toEqual({ agreed: 100, taken: 100, left: 0 });
  });

  it('EX-07-187 a return is reversed after the blanket order was cancelled', async () => {
    const ba = await room.ba();
    const order = await room.ordered(10);
    const delivery = await deliver(order, 10);
    await room.did('sales', 'close', order);
    const back = await room.cameBack('sales', delivery);
    expect(await room.state('sales', ba)).toMatchObject({ taken: 0 });
    await room.didBlanket('sales', 'cancel', ba);
    await room.reversed('sales', back);
    expect(await room.state('sales', ba)).toMatchObject({ taken: 10, left: 0 });
    expect((await room.rows('erp_blanket_sales_order', { id: ba.id }))[0].status).toBe('cancelled');
  });

  it('a line that comes back from the recycle bin is as one that was never confirmed', async () => {
    // Rule 25a of docs/stages/01/design.md. Until its next Confirm the link can be emptied (rule 324).
    const ba = await room.ba();
    const order = await room.ordered(10, { lines: [{ item: 'DESK', quantity: 10, price: null }, { item: 'SCREW', quantity: 1, price: 1 }] });
    expect(await room.again('sales', order, 0)).toMatchObject({ ok: true });
    await room.did('sales', 'reopen', order);
    const owner = await ownerOf(room);
    await owner.remove('erp_sales_order_line', order.lines[0]);
    expect(await owner.restore('erp_sales_order_line', order.lines[0])).toMatchObject({ ok: true });
    expect(await room.costs('sales', order.lines[0])).toMatchObject({ from: ba.lines[0] });
    await room.change('sales', order.lines[0], { blanket_order_line: null });
    expect(await room.costs('sales', order.lines[0])).toMatchObject({ price: 120, from: null });
  });

  it('EX-07-182 a wrong link is taken back', async () => {
    const order = await room.ordered(30);
    expect(await room.costs('sales', order.lines[0])).toMatchObject({ price: 120 });
    await deliver(order, 12);
    const ba = await room.ba();
    await room.did('sales', 'reopen', order);
    await room.change('sales', order.lines[0], { blanket_order_line: ba.lines[0] });
    await room.change('sales', order.lines[0], { blanket_order_line: null });
    await room.did('sales', 'confirm', order);
    expect(await room.costs('sales', order.lines[0])).toMatchObject({ price: 120, from: null });
    expect(await room.state('sales', ba)).toEqual({ agreed: 100, taken: 0, left: 100 });
  });

  it('what a confirmed line asks for since it was given a blanket order is not left for the next line', async () => {
    const order = await room.ordered(30);
    const ba = await room.ba({ lines: [{ item: 'DESK', quantity: 30, price: 90 }] });
    await room.did('sales', 'reopen', order);
    await room.change('sales', order.lines[0], { blanket_order_line: ba.lines[0] });
    const added = await room.addOrderLine('sales', order.id, { item: 'DESK', quantity: 1, price: null });
    expect(await room.costs('sales', (added.data.record ?? added.data).id)).toMatchObject({ price: 120, from: null });
  });
});
