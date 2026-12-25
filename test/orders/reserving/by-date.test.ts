import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { day } from '../../fixtures/stock-company';
import { openReserving, type Reservingroom } from './acts';

/** Rule 266 of docs/stages/05/design.md for sales orders. For the materials of work orders: test/making/reserving/by-date.test.ts. */
describe('Reserving at most so many days ahead', () => {
  let room: Reservingroom;
  beforeAll(async () => { room = await openReserving(); });
  afterAll(() => room?.close());
  beforeEach(() => room.start());
  afterEach(async () => {
    vi.useRealTimers();
    await room.ahead(null);
    await room.ordersAddUp();
    await room.addsUp();
  });
  const dated = (quantity: number, dates: Record<string, string>, others: Record<string, unknown> = {}) => room.sold(quantity, { lines: [{ item: 'DESK', quantity, ...dates }], ...others });
  /** From which day on a line reserves, as Sales sees it on the order. */
  const from = async ({ line }: { line: string }) => {
    const { data } = await room.call('sales', 'GET', `/data/erp_sales_order_line/${line}`);
    return (data.record ?? data).reserves_from ?? null;
  };
  const inDays = (days: number) => vi.useFakeTimers({ toFake: ['Date'], now: Date.now() + days * 86_400_000 });

  describe('EX-05-29 An order in three months', () => {
    /** Order A for 8, wanted on T+90 and not promised, then order B for 6, promised T+5. */
    const both = async () => {
      await room.desks(10);
      return [await dated(8, { wanted_on: day(90) }), await dated(6, { promised_on: day(5) })] as const;
    };
    it('A waits for its day, and Reserve gives it what is free all the same', async () => {
      await room.ahead(30);
      const [a, b] = await both();
      await room.shareOut();
      expect(await room.reserved(a, b)).toEqual([0, 6]);
      await room.did('sales', 'reserve', a);
      expect(await room.reserved(a, b)).toEqual([4, 6]);
    });
    it('without the setting', async () => {
      const [a, b] = await both();
      expect(await room.reserved(a, b)).toEqual([8, 2]);
      expect([await from(a), await from(b)]).toEqual([null, null]);
    });
    it('on T+60 the job gives A 4, and not a day earlier', async () => {
      await room.ahead(30);
      const [a, b] = await both();
      expect(await from(a)).toBe(day(60));
      inDays(59);
      await room.shareOut();
      expect(await room.reserved(a, b)).toEqual([0, 6]);
      inDays(1);
      await room.shareOut();
      expect(await room.reserved(a, b)).toEqual([4, 6]);
    });
  });

  it('the last day still reserves, a line without a day does, and a promised day goes before a wanted one', async () => {
    await room.ahead(30);
    await room.desks(10);
    const orders = [
      await dated(1, {}), await dated(1, { promised_on: day(30) }), await dated(1, { promised_on: day(31) }), await dated(1, { wanted_on: day(31) }),
      await dated(1, { wanted_on: day(31), promised_on: day(31) }), await dated(1, { wanted_on: day(20), promised_on: day(31) }), await dated(1, { promised_on: day(3), wanted_on: day(31) }),
    ];
    expect(await room.reserved(...orders)).toEqual([1, 1, 0, 0, 0, 0, 1]);
    // The job goes by the same days.
    await room.shareOut();
    expect(await room.reserved(...orders)).toEqual([1, 1, 0, 0, 0, 0, 1]);
    expect(await Promise.all(orders.map(from))).toEqual([null, null, day(1), day(1), day(1), day(1), null]);
  });

  it('who waits for its day takes no turn from the others, and the order of the others stays', async () => {
    await room.ahead(30);
    const [far, none, late, soon] = [await dated(5, { promised_on: day(40) }), await dated(5, {}), await dated(5, { promised_on: day(9) }), await dated(5, { promised_on: day(2) })];
    await room.desks(12);
    await room.shareOut(true);
    expect(await room.reserved(soon, late, none, far)).toEqual([5, 5, 2, 0]);
  });

  it('what is reserved stays when the number changes, and when the order is confirmed again', async () => {
    await room.desks(10);
    const order = await dated(8, { promised_on: day(20) });
    await room.ahead(5);
    await room.shareOut();
    expect([await room.reserved(order), await from(order)]).toEqual([[8], null]);
    await room.did('sales', 'reopen', order);
    await room.edit('sales', order.line, { quantity: 10 });
    const { data } = await room.did('sales', 'confirm', order);
    expect(data).toMatchObject({ outcome: 'later', lines: '1', days: '5' });
    // Two more wait for their day.
    expect([await room.reserved(order), await from(order)]).toEqual([[8], day(15)]);
    await room.did('sales', 'reopen', order);
    await room.edit('sales', order.line, { quantity: 6 });
    await room.did('sales', 'confirm', order);
    expect([await room.reserved(order), await room.free('DESK'), await from(order)]).toEqual([[6], 4, null]);
  });

  it('within one order the lines that are near reserve, also what a line further ahead gives back', async () => {
    await room.desks(10);
    const order = await room.confirmed('sales', { with: 'NORTH', lines: [{ item: 'DESK', quantity: 10, promised_on: day(60) }, { item: 'DESK', quantity: 7, promised_on: day(2) }] });
    const both = () => room.reserved(...order.lines.map((line) => ({ line })));
    expect(await both()).toEqual([10, 0]);
    await room.ahead(30);
    await room.did('sales', 'reopen', order);
    await room.edit('sales', order.lines[0], { quantity: 4 });
    // It is reserved in full, so nothing of it waits.
    expect((await room.did('sales', 'confirm', order)).data?.outcome).toBeUndefined();
    expect(await both()).toEqual([4, 6]);
  });

  it('what is bought for a line is reserved for it, whatever its day (rule 45)', async () => {
    await room.ahead(30);
    const order = await dated(4, { promised_on: day(90) });
    const bought = await room.confirmed('purchase', { with: 'MILL', lines: [{ item: 'DESK', quantity: 4, sales_order_line: order.line }] });
    await room.received({ with: 'MILL', lines: [{ for: bought.lines[0], quantity: 4 }] });
    expect(await room.reserved(order)).toEqual([4]);
  });

  it('the page shows from which day on it reserves only while it waits for that day', async () => {
    const order = await dated(5, { promised_on: day(50) });
    expect(await from(order)).toBeNull();
    // The orders that are there learn of the settings when the job runs.
    await room.ahead(30);
    await room.shareOut();
    expect(await from(order)).toBe(day(20));
    await room.ahead(10);
    await room.shareOut();
    expect(await from(order)).toBe(day(40));
    await room.did('sales', 'dates', [order.line], { promised_on: day(12) });
    expect(await from(order)).toBe(day(2));
    await room.did('sales', 'dates', [order.line], { promised_on: day(10) });
    expect(await from(order)).toBeNull();
    await room.did('sales', 'dates', [order.line], { promised_on: day(50) });
    await room.did('sales', 'release', order);
    expect(await from(order)).toBeNull();
    await room.did('sales', 'reserve', order);
    expect(await from(order)).toBe(day(40));
    await room.did('sales', 'reopen', order);
    expect(await from(order)).toBeNull();
    await room.did('sales', 'confirm', order);
    await room.ahead(null);
    await room.shareOut();
    expect(await from(order)).toBeNull();
  });

  it('a service and an order by hand wait for no day', async () => {
    await room.ahead(30);
    const byHand = await dated(5, { promised_on: day(50) }, { reserve_stock: 'by_hand' });
    const service = await room.confirmed('sales', { with: 'NORTH', lines: [{ item: 'ASSEMBLY', quantity: 1, promised_on: day(50) }] });
    expect([await from(byHand), await from({ line: service.lines[0] })]).toEqual([null, null]);
  });

  it('an order by hand learns of the setting when Reserve makes it reserve by itself', async () => {
    const order = await dated(5, { promised_on: day(50) }, { reserve_stock: 'by_hand' });
    await room.ahead(30);
    await room.shareOut();
    expect(await from(order)).toBeNull();
    await room.did('sales', 'reserve', order);
    expect(await from(order)).toBe(day(20));
  });

  it('an order that cannot be written keeps no other from learning of the setting', async () => {
    const orders = [await dated(5, { promised_on: day(50) }), await dated(5, { promised_on: day(50) }), await dated(5, { promised_on: day(50) })];
    await room.ahead(30);
    const first = [...(await room.rows('erp_sales_order'))].map(({ id }) => id).sort()[0];
    const engine = room.stack.kernel.getService<any>('objectql');
    const update = engine.update;
    const spied = vi.spyOn(engine, 'update').mockImplementation(async function (this: unknown, ...given: any[]) {
      if (given[1]?.id === first) throw new Error('this one cannot be written');
      return update.apply(engine, given);
    });
    try {
      await expect(room.shareOut()).rejects.toThrow('this one cannot be written');
    } finally {
      spied.mockRestore();
    }
    expect((await Promise.all(orders.map(from))).filter(Boolean)).toEqual([day(20), day(20)]);
    await room.shareOut();
    expect(await Promise.all(orders.map(from))).toEqual([day(20), day(20), day(20)]);
  });

  it('a line whose day is put off while the job is at work is not reserved', async () => {
    await room.ahead(30);
    const [soon, moved] = [await dated(5, { promised_on: day(1) }), await dated(5, { promised_on: day(2) })];
    await room.desks(10);
    // The job has read its queue when it writes the first line. Then the second gets another day.
    const engine = room.stack.kernel.getService<any>('objectql');
    const update = engine.update;
    const spied = vi.spyOn(engine, 'update').mockImplementation(async function (this: unknown, ...given: any[]) {
      if (given[1]?.id === soon.line) await update.call(engine, 'erp_sales_order_line', { id: moved.line, promised_on: day(31) }, given[2]);
      return update.apply(engine, given);
    });
    try {
      await room.shareOut();
    } finally {
      spied.mockRestore();
    }
    expect(await room.reserved(soon, moved)).toEqual([5, 0]);
  });
});
