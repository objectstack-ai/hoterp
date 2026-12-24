import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { openConfirming } from '../confirming/acts';
import { delivering } from './acts';

/** What Deliver and Receive say, and rule 36 where no example has it. */
describe('Deliver and Receive say what they did', () => {
  const open = async () => {
    const room = await openConfirming();
    return { ...room, ...delivering(room) };
  };
  let room: Awaited<ReturnType<typeof open>>;
  beforeAll(async () => {
    room = await open();
  });
  afterAll(() => room?.close());
  beforeEach(() => room.empty());
  afterEach(async () => {
    await room.addsUp();
    await room.ordersAddUp();
  });

  it('an order whose goods are in two warehouses gets two drafts, and services go on the first of them (rule 36)', async () => {
    for (const warehouse of ['SHOP', 'MAIN']) await room.receive(warehouse, [{ item: 'DESK', quantity: 5 }]);
    const order = await room.confirmed('sales', {
      with: 'NORTH', lines: [{ item: 'DESK', quantity: 1, warehouse: 'SHOP' }, { item: 'ASSEMBLY', quantity: 1 }, { item: 'DESK', quantity: 1 }],
    });
    const { answer, drafts } = await room.makes('sales', order);
    expect(drafts.map(({ warehouse, lines }) => [warehouse, ...lines.map(([line]) => line)])).toEqual([['MAIN', `${order.number}/2`, `${order.number}/3`], ['SHOP', `${order.number}/1`]]);
    expect(answer.data).toEqual({ id: drafts[0].id, drafts: drafts.map(({ number }) => number).join(', '), outcome: 'several' });
  });

  it('names who holds the goods of a line that is left out, on the order and for ticked lines', async () => {
    await room.receive('MAIN', [{ item: 'DESK', quantity: 5 }, { item: 'SCREW', quantity: 5 }]);
    const holder = await room.confirmed('sales', { with: 'NORTH', lines: [{ item: 'DESK', quantity: 5 }] });
    const order = await room.confirmed('sales', { with: 'SOUTH', lines: [{ item: 'DESK', quantity: 2 }, { item: 'SCREW', quantity: 2 }, { item: 'OIL', quantity: 1 }] });
    const ticked = await room.makes('sales', order.lines);
    expect(ticked.answer.data.failed).toEqual([
      { id: order.lines[0], message: `Reserved for ${holder.number}.` },
      { id: order.lines[2], message: 'Not on hand.' },
    ]);
    // SCREW is on a draft by now, so that nothing is left for this order.
    expect(await room.nothing('sales', order)).toBe([
      `Already on these drafts: ${ticked.drafts[0].number}.`, `5 DESK in MAIN is reserved for ${holder.number}.`, 'Not on hand: OIL @ MAIN.', `Nothing on ${order.number} can be delivered now.`,
    ].join('\n'));
    const late = await room.confirmed('sales', { with: 'SOUTH', lines: [{ item: 'DESK', quantity: 1 }, { item: 'SCREW', quantity: 1 }] });
    const { answer, drafts } = await room.makes('sales', late);
    expect(answer.data).toEqual({ id: drafts[0].id, drafts: drafts[0].number, outcome: 'held', left_out: 'DESK @ MAIN', held_by: holder.number });
  });

  it('names the new draft that took the goods from another ticked line', async () => {
    await room.receive('MAIN', [{ item: 'DESK', quantity: 3 }]);
    const orders = [];
    for (let i = 0; i < 2; i++) orders.push(await room.confirmed('sales', { with: 'SOUTH', reserve_stock: 'by_hand', lines: [{ item: 'DESK', quantity: 3 }] }));
    const { answer, drafts: [draft] } = await room.makes('sales', room.linesOf(...orders));
    expect(answer.data.failed).toEqual([{ id: orders[1].lines[0], message: `Already on these drafts: ${draft.number}.` }]);
  });

  it('a line of an order that is not confirmed is passed over and named, and the others go on (rule 36)', async () => {
    const [open, reopened] = [
      await room.confirmed('purchase', { with: 'MILL', lines: [{ item: 'DESK', quantity: 1 }] }),
      await room.confirmed('purchase', { with: 'MILL', lines: [{ item: 'DESK', quantity: 2 }] }),
    ];
    await room.did('purchase', 'reopen', reopened);
    const { answer, drafts } = await room.makes('purchase', room.linesOf(open, reopened));
    expect(drafts).toMatchObject([{ lines: [[`${open.number}/1`, 1, 'H87']] }]);
    expect(answer.data).toMatchObject({ succeeded: open.lines, failed: [{ id: reopened.lines[0], message: 'The order is not confirmed.' }] });
    expect(await room.nothing('purchase', reopened)).toBe(`Not confirmed: ${reopened.number}.\nNothing on ${reopened.number} can be received now.`);
    expect(await room.nothing('purchase', open)).toBe(`Already on these drafts: ${drafts[0].number}.\nNothing on ${open.number} can be received now.`);
  });

  it('puts at most 500 lines on a draft, as many as are posted at once (rules 10 and 33)', async () => {
    const lines = [];
    for (const count of [300, 201]) {
      const order = await room.draftOrder('purchase', { with: 'MILL', lines: [] });
      await room.seedLines('purchase', order.id, Array.from({ length: count }, () => ({ item: 'DESK', quantity: 1 })));
      await room.did('purchase', 'confirm', order);
      lines.push(...(await room.rows('erp_purchase_order_line', { purchase_order: order.id })).map(({ id }) => id as string));
    }
    const { answer, drafts } = await room.makes('purchase', lines);
    expect(drafts.map((draft) => draft.lines.length)).toEqual([500, 1]);
    expect(answer.data.succeeded).toHaveLength(501);
  });

  it('only who enters deliveries or receipts presses them', async () => {
    const order = await room.confirmed('sales', { with: 'NORTH', lines: [{ item: 'ASSEMBLY', quantity: 1 }] });
    expect(await room.press('sales', order, 'purchasing')).toMatchObject({ ok: false, status: 403 });
    expect(await room.pressLines('sales', order.lines, 'purchasing')).toMatchObject({ ok: false, status: 403 });
    expect(await room.documents('sales')).toEqual([]);
  });
});
