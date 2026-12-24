import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { UNITS } from '../../fixtures/stock-company';
import { openOrderroom } from '../orderroom';
import { delivering } from './acts';

const { piece, box, litre, usGallon, pail, hour } = UNITS;

/** Rule 36 of docs/stages/02/design.md, through the app as a clerk. */
describe('Deliver and Receive make drafts', () => {
  const open = async () => {
    const room = await openOrderroom();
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
  const holds = (...lines: Parameters<typeof room.receive>[1]) => room.receive('MAIN', lines);
  const sold = (party: string, lines: Parameters<typeof room.confirmed>[1]['lines'], others = {}) => room.confirmed('sales', { with: party, lines, ...others });
  const BY_HAND = { reserve_stock: 'by_hand' };

  it('EX-02-03 received in parts and in another unit', async () => {
    const order = await room.confirmed('purchase', { with: 'MILL', lines: [{ item: 'SCREW', quantity: 5, unit: box }] });
    const { drafts: [first] } = await room.makes('purchase', order);
    expect(first).toMatchObject({ party: 'MILL', warehouse: 'MAIN', lines: [[`${order.number}/1`, 5, box]] });
    await room.changeDraft('purchase', first, { quantity: 2 });
    await room.asPosted('purchase', first);
    const { drafts: [second] } = await room.makes('purchase', order);
    await room.changeDraft('purchase', second, { quantity: 350, unit: piece });
    await room.asPosted('purchase', second);
    expect(await room.line('purchase', order.lines[0])).toMatchObject({ ordered: 1000, delivered: 750, open: 250 });
    const { answer, drafts: [rest] } = await room.makes('purchase', order);
    expect(rest.lines).toEqual([[`${order.number}/1`, 1.25, box]]);
    expect(answer.data).toEqual({ id: rest.id, drafts: rest.number });
  });

  it('EX-02-11 a box that changes', async () => {
    await holds({ item: 'SCREW', quantity: 1000 });
    const order = await sold('NORTH', [{ item: 'SCREW', quantity: 3, unit: box }]);
    await room.unitHolds('SCREW', box, 250);
    expect((await room.makes('sales', order)).drafts).toMatchObject([{ lines: [[`${order.number}/1`, 600, piece]] }]);
  });

  it('EX-02-12 gallons', async () => {
    await holds({ item: 'OIL', quantity: 20 });
    const order = await sold('NORTH', [{ item: 'OIL', quantity: 2, unit: usGallon }]);
    const { drafts: [first] } = await room.makes('sales', order);
    expect(first.lines).toEqual([[`${order.number}/1`, 2, usGallon]]);
    await room.changeDraft('sales', first, { quantity: 1 });
    await room.asPosted('sales', first);
    expect(await room.line('sales', order.lines[0])).toMatchObject({ ordered: 7.571, delivered: 3.785, open: 3.786 });
    expect((await room.makes('sales', order)).drafts).toMatchObject([{ lines: [[`${order.number}/1`, 3.786, litre]] }]);
  });

  it('EX-02-25 what can leave now', async () => {
    await holds({ item: 'DESK', quantity: 6 }, { item: 'SCREW', quantity: 500 });
    const order = await sold('NORTH', [
      { item: 'DESK', quantity: 10 }, { item: 'DESK', quantity: 5, warehouse: 'SHOP' }, { item: 'SCREW', quantity: 100 }, { item: 'ASSEMBLY', quantity: 2 },
    ]);
    const { answer, drafts } = await room.makes('sales', order);
    expect(drafts).toMatchObject([
      { party: 'NORTH', warehouse: 'MAIN', lines: [[`${order.number}/1`, 6, piece], [`${order.number}/3`, 100, piece], [`${order.number}/4`, 2, hour]] },
    ]);
    expect(answer.data).toEqual({ id: drafts[0].id, drafts: drafts[0].number, outcome: 'not_on_hand', not_on_hand: 'DESK @ SHOP' });
    expect(await room.nothing('sales', order)).toBe(
      `Already on these drafts: ${drafts[0].number}.\nNot on hand: DESK @ SHOP.\nNothing on ${order.number} can be delivered now.`,
    );
  });

  it('EX-02-26 free goods count too', async () => {
    await holds({ item: 'DESK', quantity: 10 });
    await sold('NORTH', [{ item: 'DESK', quantity: 7 }]);
    const order = await sold('SOUTH', [{ item: 'DESK', quantity: 2 }, { item: 'DESK', quantity: 4 }], BY_HAND);
    expect((await room.makes('sales', order)).drafts).toMatchObject([{ party: 'SOUTH', lines: [[`${order.number}/1`, 2, piece], [`${order.number}/2`, 1, piece]] }]);
  });

  it('EX-02-51 filling in batches on a delivery: what Deliver leaves to it', async () => {
    await room.batch('GLUE', 'L1', new Date(Date.now() + 5 * 86_400_000).toISOString().slice(0, 10));
    await room.batch('GLUE', 'L2', new Date(Date.now() + 30 * 86_400_000).toISOString().slice(0, 10));
    await holds({ item: 'GLUE', batch: 'L1', quantity: 3 }, { item: 'GLUE', batch: 'L2', quantity: 10 });
    const order = await sold('NORTH', [{ item: 'GLUE', quantity: 2, unit: pail }]);
    expect((await room.makes('sales', order)).drafts).toMatchObject([{ lines: [[`${order.number}/1`, 2, pail]] }]);
  });

  it('EX-02-63 several orders share what is free', async () => {
    await holds({ item: 'DESK', quantity: 6 });
    const a = await sold('SOUTH', [{ item: 'DESK', quantity: 3 }], BY_HAND);
    const b = await sold('SOUTH', [{ item: 'DESK', quantity: 5 }], BY_HAND);
    const { answer, drafts } = await room.makes('sales', room.linesOf(b, a));
    expect(drafts).toMatchObject([{ party: 'SOUTH', warehouse: 'MAIN', lines: [[`${a.number}/1`, 3, piece], [`${b.number}/1`, 3, piece]] }]);
    expect(answer.data).toEqual({
      drafts: [{ id: drafts[0].id, number: drafts[0].number, party: 'SOUTH', warehouse: 'MAIN', lines: 2 }], succeeded: room.linesOf(b, a), failed: [],
    });
  });

  it('EX-02-64 services on their own', async () => {
    const alone = await sold('NORTH', [{ item: 'ASSEMBLY', quantity: 4 }]);
    const withGoods = await sold('NORTH', [{ item: 'DESK', quantity: 1 }, { item: 'ASSEMBLY', quantity: 2 }]);
    const { drafts: [draft] } = await room.makes('sales', alone);
    expect(draft).toMatchObject({ party: 'NORTH', warehouse: null, lines: [[`${alone.number}/1`, 4, hour]] });
    await room.asPosted('sales', draft);
    expect(await room.line('sales', alone.lines[0])).toMatchObject({ delivered: 4, open: 0 });
    expect(await room.nothing('sales', alone)).toBe(`Nothing on ${alone.number} is open.`);
    expect(await room.nothing('sales', withGoods)).toBe(`Nothing on ${withGoods.number} can be delivered now: what is open is not on hand.`);
    // Ticked without the goods of its order.
    expect(await room.nothing('sales', [withGoods.lines[1]])).toBe(
      `The services on ${withGoods.number} go with its goods, and those are still open.\nNothing on ${withGoods.number} can be delivered now.`,
    );
  });

  it('EX-02-97 two customers and two addresses', async () => {
    await holds({ item: 'DESK', quantity: 20 });
    const at = (delivery_address: string, quantity: number) => sold('NORTH', [{ item: 'DESK', quantity }], { delivery_address });
    const orders = [await at('Plant 1', 2), await at('Plant 1', 3), await at('Plant 2', 4), await sold('SOUTH', [{ item: 'DESK', quantity: 5 }])];
    const { answer, drafts } = await room.makes('sales', room.linesOf(...orders));
    const [a, b, c, d] = orders.map(({ number }) => `${number}/1`);
    expect(drafts).toMatchObject([
      { party: 'NORTH', address: 'Plant 1', lines: [[a, 2, piece], [b, 3, piece]] },
      { party: 'NORTH', address: 'Plant 2', lines: [[c, 4, piece]] },
      { party: 'SOUTH', lines: [[d, 5, piece]] },
    ]);
    expect(answer.data.drafts.map(({ party, lines }: Record<string, unknown>) => [party, lines])).toEqual([['NORTH', 2], ['NORTH', 1], ['SOUTH', 1]]);
  });

  it('EX-02-114 several at once', async () => {
    const mill = await room.confirmed('purchase', { with: 'MILL', lines: [{ item: 'DESK', quantity: 2 }, { item: 'SCREW', quantity: 3, warehouse: 'SHOP' }] });
    const paintco = await room.confirmed('purchase', { with: 'PAINTCO', lines: [{ item: 'OIL', quantity: 5 }] });
    expect((await room.makes('purchase', room.linesOf(mill, paintco))).drafts).toMatchObject([
      { party: 'MILL', warehouse: 'MAIN', lines: [[`${mill.number}/1`, 2, piece]] },
      { party: 'MILL', warehouse: 'SHOP', lines: [[`${mill.number}/2`, 3, piece]] },
      { party: 'PAINTCO', warehouse: 'MAIN', lines: [[`${paintco.number}/1`, 5, litre]] },
    ]);
    await holds({ item: 'DESK', quantity: 10 });
    const north = await sold('NORTH', [{ item: 'DESK', quantity: 2 }]);
    const south = await sold('SOUTH', [{ item: 'DESK', quantity: 5 }, { item: 'ASSEMBLY', quantity: 1 }]);
    expect((await room.makes('sales', room.linesOf(north, south))).drafts).toMatchObject([
      { party: 'NORTH', warehouse: 'MAIN', lines: [[`${north.number}/1`, 2, piece]] },
      { party: 'SOUTH', warehouse: 'MAIN', lines: [[`${south.number}/1`, 5, piece], [`${south.number}/2`, 1, hour]] },
    ]);
  });

  it('EX-02-117 goods on a draft are not proposed again', async () => {
    await holds({ item: 'DESK', quantity: 10 });
    const north = await sold('NORTH', [{ item: 'DESK', quantity: 3 }]);
    const { drafts: [first] } = await room.makes('sales', north);
    expect(first.lines).toEqual([[`${north.number}/1`, 3, piece]]);
    const a = await sold('SOUTH', [{ item: 'DESK', quantity: 4 }, { item: 'DESK', quantity: 4 }], BY_HAND);
    const { drafts: [second] } = await room.makes('sales', a);
    expect(second.lines).toEqual([[`${a.number}/1`, 4, piece], [`${a.number}/2`, 3, piece]]);
    const nothing = (order: string) =>
      `Already on these drafts: ${second.number}.\n3 DESK in MAIN is reserved for ${north.number}.\nNothing on ${order} can be delivered now.`;
    expect(await room.nothing('sales', a)).toBe(nothing(a.number));
    const b = await sold('SOUTH', [{ item: 'DESK', quantity: 2 }], BY_HAND);
    expect(await room.nothing('sales', b)).toBe(nothing(b.number));
    await room.asPosted('sales', first);
    await room.asPosted('sales', second);
    expect(await room.onHand()).toEqual({});
    expect([(await room.line('sales', a.lines[1])).open, (await room.line('sales', b.lines[0])).open]).toEqual([1, 2]);
  });
});
