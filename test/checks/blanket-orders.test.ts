import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { openBlanketroom, type Blanketroom } from '../orders/blanket/acts';
import { checking } from './checking';

/** Rules 401 and 404 of docs/stages/07/design.md for what orders have taken of a blanket order (rule 325). */
describe('The check of what is kept, on blanket orders', () => {
  let room: Blanketroom;
  let acts: ReturnType<typeof checking>;
  beforeAll(async () => { room = await openBlanketroom(); acts = checking(room); });
  afterAll(() => room?.close());
  beforeEach(async () => {
    await room.start();
    await acts.forgetChecks();
  });

  it.each(['sales', 'purchase'] as const)('of %s: taken and left are put right', async (side) => {
    const party = side === 'sales' ? 'NORTH' : 'MILL';
    const blanket = await room.blanket(side, { with: party, lines: [{ item: 'DESK', quantity: 100, price: 90 }] });
    await room.confirmed(side, { with: party, lines: [{ item: 'DESK', quantity: 30, price: null }] });
    expect(await room.state(side, blanket)).toEqual({ agreed: 100, taken: 30, left: 70 });
    expect(await acts.differences()).toEqual([]);
    await acts.spoil(`erp_blanket_${side}_order_line`, blanket.lines[0], 'taken_quantity', 5);
    await acts.spoil(`erp_blanket_${side}_order_line`, blanket.lines[0], 'left_quantity', -5);
    expect(await acts.differences()).toMatchObject([['taken', expect.stringContaining(blanket.number), '35', '30']]);
    expect(await acts.rebuilt()).toMatchObject({ rebuilt: 1 });
    expect(await room.state(side, blanket)).toEqual({ agreed: 100, taken: 30, left: 70 });
    expect(await acts.differences()).toEqual([]);
  });

  it('what is reserved goes down to what is open', async () => {
    const order = await room.ordered(10);
    await room.delivered({ with: 'NORTH', lines: [{ for: order.lines[0], quantity: 4 }] });
    const line = async () => (await room.rows('erp_sales_order_line', { id: order.lines[0] }))[0];
    await acts.spoil('erp_sales_order_line', order.lines[0], 'delivered_quantity', -4);
    await acts.spoil('erp_sales_order_line', order.lines[0], 'open_quantity', 4);
    await acts.spoil('erp_sales_order_line', order.lines[0], 'reserved_quantity', 10 - Number((await line()).reserved_quantity ?? 0));
    expect(await acts.differences()).toMatchObject([['delivered', expect.anything(), '0', '4']]);
    expect(await acts.rebuilt()).toMatchObject({ rebuilt: 1 });
    expect(await line()).toMatchObject({ delivered_quantity: 4, open_quantity: 6, reserved_quantity: 6 });
  });

  it('a closed order takes what is delivered, also when that is put right', async () => {
    const ba = await room.ba();
    const order = await room.ordered(10);
    await room.delivered({ with: 'NORTH', lines: [{ for: order.lines[0], quantity: 4 }] });
    // Wrong before the order is closed, so the blanket order counts one too many.
    await acts.spoil('erp_sales_order_line', order.lines[0], 'delivered_quantity', 1);
    await room.did('sales', 'close', order);
    expect([await room.takes('sales', order.lines[0]), (await room.state('sales', ba)).taken]).toEqual([5, 5]);
    expect(await acts.differences()).toMatchObject([['delivered', expect.stringContaining(order.number), '5', '4']]);
    expect(await acts.rebuilt()).toMatchObject({ rebuilt: 1 });
    expect([await room.takes('sales', order.lines[0]), (await room.state('sales', ba)).taken]).toEqual([4, 4]);
    expect(await acts.differences()).toEqual([]);
  });
});
