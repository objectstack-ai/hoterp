import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { day } from '../../fixtures/stock-company';
import { openReserving, type Reservingroom } from './acts';

/** Rule 43 of docs/stages/02/design.md. The numbers of the examples are those of docs/stages/02/examples.md. */
describe('Sharing out what has become free', () => {
  let room: Reservingroom;
  beforeAll(async () => { room = await openReserving(); });
  afterAll(() => room?.close());
  beforeEach(() => room.start());
  afterEach(async () => {
    await room.ordersAddUp();
    await room.addsUp();
  });
  const line = (order: { line: string }) => room.line('sales', order.line);

  it('EX-02-20 Giving goods to another order', async () => {
    await room.desks(10);
    const [north, south] = [await room.sold(8), await room.sold(5, { with: 'SOUTH' })];
    const now = async () => [...(await room.reserved(north, south)), await room.free('DESK')];
    expect(await now()).toEqual([8, 2, 0]);
    await room.did('sales', 'release', north);
    expect(await now()).toEqual([0, 2, 8]);
    await room.did('sales', 'reserve', south);
    expect(await now()).toEqual([0, 5, 5]);
    await room.shareOut();
    expect(await now()).toEqual([0, 5, 5]);
    await room.did('sales', 'reserve', north);
    expect(await now()).toEqual([5, 5, 0]);
  });

  it('EX-02-21 Who gets what came in', async () => {
    const a = await room.promised(5, day(10));
    const b = await room.promised(4, day(3));
    const c = await room.promised(6, null);
    const d = await room.promised(3, day(3));
    await room.desks(10);
    await room.shareOut();
    expect(await room.reserved(b, d, a, c)).toEqual([4, 3, 3, 0]);
    expect(await room.free('DESK')).toBe(0);
  });

  it('EX-02-22 Bought for an order', async () => {
    const north = await room.promised(5, day(1));
    const south = await room.promised(6, day(9), { with: 'SOUTH' });
    const bought = await room.confirmed('purchase', { with: 'MILL', lines: [{ item: 'DESK', quantity: 8, sales_order_line: south.line }] });
    await room.received({ with: 'MILL', lines: [{ for: bought.lines[0], quantity: 8 }] });
    expect([...(await room.reserved(south, north)), await room.free('DESK')]).toEqual([6, 0, 2]);
    await room.shareOut();
    expect([...(await room.reserved(south, north)), await room.free('DESK')]).toEqual([6, 2, 0]);
  });

  it('EX-02-33 The rest is not coming', async () => {
    await room.desks(7);
    const order = await room.sold(10);
    expect(await room.deliver(order.line, 7)).toMatchObject({ ok: true });
    await room.desks(3);
    await room.shareOut();
    expect(await line(order)).toMatchObject({ open: 3, reserved: 3 });
    await room.did('sales', 'close', order);
    expect(await line(order)).toMatchObject({ open: 0, reserved: 0 });
    expect(await room.free('DESK')).toBe(3);
    await room.did('sales', 'reopen', order);
    await room.did('sales', 'confirm', order);
    expect((await room.head('sales', order)).revision).toBe(2);
    expect(await line(order)).toMatchObject({ ordered: 10, delivered: 7, open: 3, reserved: 3 });
  });

  it.each([{ left: 'confirmed again', a: 5, b: 1, free: 0 }, { left: 'left reopened', a: 0, b: 5, free: 1 }])(
    'EX-02-56 The first confirmation counts: A $left', async ({ left, ...expected }) => {
      const [a, b] = [await room.promised(5, day(3)), await room.promised(5, day(3))];
      await room.did('sales', 'reopen', a);
      if (left === 'confirmed again') await room.did('sales', 'confirm', a);
      await room.desks(6);
      await room.shareOut();
      const [ofA, ofB] = await room.reserved(a, b);
      expect({ a: ofA, b: ofB, free: await room.free('DESK') }).toEqual(expected);
    });

  it('of two orders promised for the same day, the one that was confirmed first comes first, also with the higher number', async () => {
    const drafts = [];
    for (let i = 0; i < 2; i++) drafts.push(await room.draftOrder('sales', { with: 'NORTH', lines: [{ item: 'DESK', quantity: 5, promised_on: day(3) }] }));
    const [lower, higher] = drafts;
    expect(lower.number < higher.number).toBe(true);
    await room.did('sales', 'confirm', higher);
    await new Promise((done) => setTimeout(done, 5));
    await room.did('sales', 'confirm', lower);
    await room.desks(6);
    await room.shareOut();
    expect(await room.reserved({ line: higher.lines[0] }, { line: lower.lines[0] })).toEqual([5, 1]);
  });

  it('EX-02-57 Between two runs of the job', async () => {
    const a = await room.sold(5);
    await room.desks(5);
    const b = await room.sold(5);
    await room.shareOut();
    expect(await room.reserved(b, a)).toEqual([5, 0]);
  });

  it('EX-02-58 A date moves', async () => {
    const [a, b] = [await room.promised(5, day(10)), await room.promised(5, day(3))];
    await room.did('sales', 'dates', [a.line], { promised_on: day(1) });
    await room.desks(4);
    await room.shareOut();
    expect(await room.reserved(a, b)).toEqual([4, 0]);
    expect((await room.head('sales', a)).revision).toBe(1);
  });

  // The two at the same moment: test/postgres/sharing-out.test.ts.
  it.each(['the job', 'the delivery'])('EX-02-61 The job and a delivery: %s first', async (first) => {
    await room.desks(4);
    const order = await room.sold(10);
    await room.desks(10);
    const deliver = async () => expect(await room.deliver(order.line, 4)).toMatchObject({ ok: true });
    if (first === 'the job') await room.shareOut();
    await deliver();
    await room.shareOut();
    expect(await line(order)).toMatchObject({ delivered: 4, open: 6, reserved: 6 });
    expect(await room.onHand()).toEqual({ 'DESK MAIN': 10 });
    expect(await room.free('DESK')).toBe(4);
  });

  it('EX-02-88 Nothing to share while too much is reserved', async () => {
    await room.desks(10);
    await room.sold(6);
    await room.sold(4);
    await room.counted(7);
    const third = await room.sold(2);
    expect([...(await room.reserved(third)), await room.free('DESK')]).toEqual([0, -3]);
    await room.desks(4);
    await room.shareOut();
    expect([...(await room.reserved(third)), await room.free('DESK')]).toEqual([1, 0]);
  });

  it('EX-02-91 Delivered before the job came', async () => {
    await room.desks(3);
    const order = await room.sold(10);
    await room.desks(7);
    expect(await room.reserved(order)).toEqual([3]);
    expect(await room.deliver(order.line, 5)).toMatchObject({ ok: true });
    expect(await line(order)).toMatchObject({ open: 5, reserved: 0 });
    expect([await room.onHand(), await room.free('DESK')]).toEqual([{ 'DESK MAIN': 5 }, 5]);
    await room.shareOut();
    expect(await room.reserved(order)).toEqual([5]);
  });

  it('gives nothing of a batch that has expired, and nothing of another warehouse', async () => {
    const { lines: [glue, desk] } = await room.confirmed('sales', { with: 'NORTH', lines: [{ item: 'GLUE', quantity: 9 }, { item: 'DESK', quantity: 2 }] });
    await room.batch('GLUE', 'KEEPS', day(0));
    await room.batch('GLUE', 'EXPIRED', day(-1));
    await room.receive('MAIN', [{ item: 'GLUE', batch: 'KEEPS', quantity: 2.5 }, { item: 'GLUE', batch: 'EXPIRED', quantity: 4 }]);
    await room.desks(2, 'SHOP');
    await room.shareOut();
    expect(await room.reserved({ line: glue }, { line: desk })).toEqual([2.5, 0]);
  });

  it('serves the lines of one order by their numbers, and what is left goes to the next order', async () => {
    const { lines } = await room.confirmed('sales', { with: 'NORTH', lines: [{ item: 'DESK', quantity: 3 }, { item: 'DESK', quantity: 3 }] });
    const next = await room.sold(3);
    await room.desks(7);
    await room.shareOut();
    expect(await room.reserved({ line: lines[0] }, { line: lines[1] }, next)).toEqual([3, 3, 1]);
  });

  it('goes on with the others when a line cannot be written, tells the job so, and lets nobody overtake that line', async () => {
    const [first, second] = [await room.promised(3, day(1)), await room.promised(3, day(2))];
    const { lines: [oil] } = await room.confirmed('sales', { with: 'NORTH', lines: [{ item: 'OIL', quantity: 2 }] });
    await room.receive('MAIN', [{ item: 'DESK', quantity: 4 }, { item: 'OIL', quantity: 2 }]);
    const engine = room.stack.kernel.getService<any>('objectql');
    const update = engine.update;
    const broken = vi.spyOn(engine, 'update').mockImplementation(function (this: unknown, ...given: any[]) {
      if (given[1]?.id === first.line) throw new Error('the disk is full');
      return update.apply(engine, given);
    });
    try {
      await expect(room.shareOut()).rejects.toThrow('the disk is full');
    } finally {
      broken.mockRestore();
    }
    expect(await room.reserved(first, second, { line: oil })).toEqual([0, 0, 2]);
    await room.shareOut();
    expect(await room.reserved(first, second)).toEqual([3, 1]);
  });

  it('serves more lines than it takes at once in the same order, also when the first of them cannot be written', async () => {
    // Entered latest first, so that the order in which they are read is not the order of rule 43.
    const desks: { line: string }[] = [];
    for (let days = 12; days > 0; days--) desks.unshift(await room.promised(1, day(days)));
    const { lines } = await room.confirmed('sales', { with: 'SOUTH', lines: Array.from({ length: 5 }, () => ({ item: 'OIL', quantity: 1, promised_on: day(0) })) });
    await room.receive('MAIN', [{ item: 'DESK', quantity: 10 }, { item: 'OIL', quantity: 5 }]);
    const engine = room.stack.kernel.getService<any>('objectql');
    const update = engine.update;
    const broken = vi.spyOn(engine, 'update').mockImplementation(function (this: unknown, ...given: any[]) {
      if (given[1]?.id === lines[0]) throw new Error('the disk is full');
      return update.apply(engine, given);
    });
    try {
      await expect(room.shareOut(true)).rejects.toThrow('the disk is full');
    } finally {
      broken.mockRestore();
    }
    expect(await room.reserved(...desks)).toEqual([...Array(10).fill(1), 0, 0]);
    expect(await room.reserved(...lines.map((line) => ({ line })))).toEqual(Array(5).fill(0));
    await room.shareOut(true);
    expect(await room.reserved(...lines.map((line) => ({ line })))).toEqual(Array(5).fill(1));
  });

  it('looks again when it is through, and gives out what has come in meanwhile', async () => {
    const [desk, oil] = [await room.sold(3), await room.sold(1, { lines: [{ item: 'OIL', quantity: 2 }] })];
    await room.desks(3);
    const engine = room.stack.kernel.getService<any>('objectql');
    const aggregate = engine.aggregate;
    let looked = 0;
    const watched = vi.spyOn(engine, 'aggregate').mockImplementation(async function (this: unknown, ...given: any[]) {
      // What the job asks for when it begins a round.
      if (given[0] === 'erp_sales_order_line' && given[1]?.where?.open_quantity && ++looked === 2) await room.receive('MAIN', [{ item: 'OIL', quantity: 2 }]);
      return aggregate.apply(engine, given);
    });
    try {
      await room.shareOut();
    } finally {
      watched.mockRestore();
    }
    expect(await room.reserved(desk, oil)).toEqual([3, 2]);
  });
});
