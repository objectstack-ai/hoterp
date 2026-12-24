import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { openConfirming } from '../confirming/acts';
import { day } from '../../fixtures/stock-company';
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
    const both = await room.confirmed('sales', { with: 'SOUTH', lines: [{ item: 'DESK', quantity: 1 }, { item: 'SCREW', quantity: 1 }, { item: 'OIL', quantity: 1 }] });
    const { answer: told, drafts: [one] } = await room.makes('sales', both);
    expect(told.data).toEqual({
      id: one.id, drafts: one.number, outcome: 'held_and_not_on_hand', left_out: 'DESK @ MAIN', held_by: holder.number, not_on_hand: 'OIL @ MAIN',
    });
  });

  it('a draft from another warehouse than that of its order line takes what is free there, although the line is reserved (rule 36)', async () => {
    for (const [warehouse, quantity] of [['MAIN', 8], ['SHOP', 5]] as const) await room.receive(warehouse, [{ item: 'DESK', quantity }]);
    const reserved = await room.confirmed('sales', { with: 'NORTH', lines: [{ item: 'DESK', quantity: 8 }] });
    const draft = await room.create('clerk', 'erp_delivery', { customer: room.idOf('NORTH'), warehouse: room.idOf('SHOP') });
    await room.create('clerk', 'erp_delivery_line', { delivery: draft.id, order_line: reserved.lines[0], quantity: 5 });
    const order = await room.confirmed('sales', { with: 'SOUTH', reserve_stock: 'by_hand', lines: [{ item: 'DESK', quantity: 5, warehouse: 'SHOP' }] });
    expect(await room.nothing('sales', order)).toBe(`Already on these drafts: ${draft.delivery_number}.\nNothing on ${order.number} can be delivered now.`);
  });

  it('goods whose batch has expired are not on hand for Deliver', async () => {
    await room.batch('GLUE', 'OLD', day(-1));
    await room.receive('MAIN', [{ item: 'GLUE', batch: 'OLD', quantity: 5 }], { date: day(-5) });
    const order = await room.confirmed('sales', { with: 'NORTH', lines: [{ item: 'GLUE', quantity: 2 }] });
    expect(await room.nothing('sales', order)).toBe(`Nothing on ${order.number} can be delivered now: what is open is not on hand.`);
  });

  it('says of each order what is true of it: a service that waits for its goods, and goods that are not there', async () => {
    await room.receive('MAIN', [{ item: 'DESK', quantity: 1 }]);
    const waits = await room.confirmed('sales', { with: 'NORTH', lines: [{ item: 'DESK', quantity: 1 }, { item: 'ASSEMBLY', quantity: 1 }] });
    const lacks = await room.confirmed('sales', { with: 'NORTH', lines: [{ item: 'OIL', quantity: 1 }] });
    expect(await room.nothing('sales', [waits.lines[1], lacks.lines[0]])).toBe([
      'Not on hand: OIL @ MAIN.', `The services on ${waits.number} go with its goods, and those are still open.`, `Nothing on ${waits.number}, ${lacks.number} can be delivered now.`,
    ].join('\n'));
  });

  it.each(['sales', 'purchase'] as const)('a draft return on the %s side holds nothing of what is open', async (side) => {
    if (side === 'sales') await room.receive('MAIN', [{ item: 'DESK', quantity: 2 }]);
    const order = await room.confirmed(side, { with: side === 'sales' ? 'NORTH' : 'MILL', lines: [{ item: 'DESK', quantity: 2 }] });
    const { drafts: [first] } = await room.makes(side, order);
    await room.asReturn(side, first);
    expect((await room.makes(side, order)).drafts).toMatchObject([{ lines: [[`${order.number}/1`, 2, 'H87']] }]);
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

  it('only who enters deliveries or receipts presses them', async () => {
    const order = await room.confirmed('sales', { with: 'NORTH', lines: [{ item: 'ASSEMBLY', quantity: 1 }] });
    expect(await room.press('sales', order, 'purchasing')).toMatchObject({ ok: false, status: 403 });
    expect(await room.pressLines('sales', order.lines, 'purchasing')).toMatchObject({ ok: false, status: 403 });
    expect(await room.documents('sales')).toEqual([]);
  });

  // The last one: emptying the room of 501 lines takes nearly the minute that a hook has.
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
});
