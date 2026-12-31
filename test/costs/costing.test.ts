import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { day } from '../fixtures/stock-company';
import { IN_PARTS, NO_TIME, openCosting, type CostingJob, type Costingroom } from './costing-room';

/** When the costing job values an item: rule 80 and *How it is posted* of docs/stages/03/design.md. What it works out is in average.test.ts. */
describe('The costing job', () => {
  let room: Costingroom;
  beforeAll(async () => {
    room = await openCosting();
  });
  afterAll(() => room?.close());
  beforeEach(() => room.start());
  const run = async (name?: CostingJob) => expect(await room.run(name)).toBeUndefined();
  const T = day(0);
  const averages = async () => (await room.rows('erp_value_ledger', { kind: 'average' })).map(({ amount }) => Number(amount));

  // The first, because a company never loses its currency again.
  it('values nothing until the company has a currency', async () => {
    await room.receive('MAIN', [{ item: 'DESK', quantity: 10, unit_cost: 5 }]);
    expect(await room.run()).toBeUndefined();
    expect(await room.itemCosts()).toEqual(new Map());
    await room.currency('USD');
    expect(await room.run()).toBeUndefined();
    expect((await room.itemCosts()).get('DESK')).toMatchObject({ value: 50 });
    expect(await room.valueRows()).toHaveLength(1);
  });

  it('values what something was posted about, and nothing else, and nothing twice', async () => {
    await room.receive('MAIN', [{ item: 'DESK', quantity: 10, unit_cost: 5 }, { item: 'SCREW', quantity: 100, unit_cost: 1 }], { date: day(-5) });
    await room.issue('MAIN', [{ item: 'DESK', quantity: 4 }], { date: day(-4) });
    await room.earlier(3);
    const before = Date.now();
    expect(await room.run()).toBeUndefined();
    const now = await room.itemCosts();
    expect([...now.keys()].sort()).toEqual(['DESK', 'SCREW']);
    expect(now.get('DESK')).toMatchObject({ quantity: 6, value: 30, last_value: 50, last_quantity: 10 });
    expect(Number(new Date(now.get('DESK')!.valued_through))).toBeGreaterThanOrEqual(before - 1000);
    expect(await averages()).toEqual([-20]);

    // Nothing is new. After an issue DESK is, from the day of that issue on.
    expect(await room.run()).toBeUndefined();
    expect(await room.itemCosts()).toEqual(now);
    await room.issue('MAIN', [{ item: 'DESK', quantity: 1 }], { date: day(-2) });
    expect(await room.run()).toBeUndefined();
    const then = await room.itemCosts();
    expect(then.get('SCREW')).toEqual(now.get('SCREW'));
    expect(then.get('DESK')).toMatchObject({ quantity: 5, value: 25 });
    expect((await averages()).sort((a, b) => a - b)).toEqual([-20, -5]);
  });

  it('values again what was posted less than two minutes before it was valued: that may not have been there to see', async () => {
    await room.receive('MAIN', [{ item: 'DESK', quantity: 10, unit_cost: 5 }]);
    const valued = async () => (await room.itemCosts()).get('DESK')!.valued_through;
    await room.run();
    const first = await valued();
    await room.run();
    expect(await valued()).not.toEqual(first);
    // Every night that is a day.
    await room.earlier(60);
    const old = await valued();
    await room.write('erp_stock_ledger', { id: (await room.rows('erp_stock_ledger'))[0].id, posted_at: new Date(Number(new Date(old)) - 23 * 3_600_000).toISOString() });
    await room.remove('erp_value_ledger');
    await room.run();
    expect(await valued()).toEqual(old);
  });

  it('gives what came in before costs were kept the rows that its posting would have written', async () => {
    const order = await room.confirmed('purchase', { with: 'MILL', lines: [{ item: 'DESK', quantity: 10, price: 10 }] });
    const first = await room.received({ with: 'MILL', date: day(-9), lines: [{ for: order.lines[0], quantity: 6 }] });
    await room.cameBack('purchase', first, { ...room.some(first, 2), date: day(-8) });
    const wrong = await room.received({ with: 'MILL', date: day(-7), lines: [{ for: order.lines[0], quantity: 4 }] });
    await room.reversed('purchase', wrong, { receipt_date: day(-6) });
    const plain = await room.receive('MAIN', [{ item: 'DESK', quantity: 5, unit_cost: 8 }], { date: day(-5), supplier: room.idOf('MILL') });
    expect(await room.press('erp_stock_movement', 'erp_reverse_movement', plain.id, 'manager', { movement_date: day(-3) })).toMatchObject({ ok: true });
    await room.receive('SHOP', [{ item: 'DESK', quantity: 3, unit_cost: 7 }], { date: day(-2) });
    await room.moved({ type: 'transfer', from: 'SHOP', to: 'MAIN', lines: [{ item: 'DESK', quantity: 1 }], date: day(-1) });
    const about = async () => (await room.rows('erp_value_ledger', { kind: 'price' }))
      .map(({ stock_ledger, value_date, quantity, unit, amount, expected }) => [stock_ledger, String(value_date).slice(0, 10), Number(quantity), unit, Number(amount), Boolean(expected)].join(' ')).sort();
    const posted = await about();
    expect(posted).toHaveLength(7);
    for (const object of ['erp_value_ledger', 'erp_purchase_order_cost']) await room.remove(object);

    expect(await room.run()).toBeUndefined();
    expect(await about()).toEqual(posted);
    expect(await room.orderCosts(order.lines[0])).toMatchObject([[T, 100, 'USD', 10, 1]]);
    await room.valuesAddUp();
    // They name the order and the movement, and nobody posted them.
    const rows = await room.rows('erp_value_ledger', { kind: 'price' });
    expect(new Set(rows.map(({ source_object, posted_by }) => `${source_object} ${posted_by}`))).toEqual(new Set(['erp_purchase_order null', 'erp_stock_movement null']));
    expect((await room.itemCosts()).get('DESK')).toMatchObject({ quantity: 7, cost_missing: false });
  });

  /** 10 DESK that came for 800 EUR before costs were kept, with others, and no exchange rate for them. */
  const waiting = async () => {
    await room.exchange('EUR', 0.8, day(-200)); // only to confirm it
    const order = await room.confirmed('purchase', { with: 'HOLZ', currency: 'EUR', lines: [{ item: 'DESK', quantity: 10, price: 80 }] });
    await room.received({ with: 'HOLZ', date: day(-9), lines: [{ for: order.lines[0], quantity: 10 }] });
    await room.receive('MAIN', [{ item: 'DESK', quantity: 2, unit_cost: 100 }, { item: 'SCREW', quantity: 5 }], { date: day(-10) });
    await room.issue('MAIN', [{ item: 'DESK', quantity: 4 }], { date: day(-8) });
    for (const object of ['erp_value_ledger', 'erp_purchase_order_cost', 'sys_exchange_rate']) await room.remove(object); // as if this was all before costs were kept
    await room.earlier(60);
    await run();
  };
  const ago = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString();
  /** As if a rate had been changed last at that time, or the job had looked at an item. */
  const touched = (object: 'sys_exchange_rate' | 'erp_item_cost', at: string | null, where: object) =>
    room.stack.kernel.getService<any>('objectql').update(object, { [object === 'erp_item_cost' ? 'looked_at' : 'updated_at']: at }, { multi: true, where, context: { isSystem: true, preserveAudit: true } });

  it('after an update: of an item that already said *Cost Missing* the next run lists the goods, once', async () => {
    const [first, second] = [await room.receive('MAIN', [{ item: 'DESK', quantity: 10 }], { date: day(-9) }), await room.receive('MAIN', [{ item: 'DESK', quantity: 4 }, { item: 'SCREW', quantity: 5 }], { date: day(-5) })];
    await room.receive('MAIN', [{ item: 'DESK', quantity: 2, unit_cost: 7 }], { date: day(-4) });
    expect(await room.run()).toBeUndefined();
    const listed = async () => (await room.rows('erp_goods_without_cost')).map((row) => [row.source_record, room.codeOf(row.item), Number(row.quantity)]).sort();
    const all = [[first.id, 'DESK', 10], [second.id, 'DESK', 4], [second.id, 'SCREW', 5]].sort();
    expect(await listed()).toEqual(all);
    const figures = async () => [...(await room.itemCosts())].map(([code, { quantity, value, missing_since, cost_missing }]) => [code, quantity, value, missing_since, cost_missing]).sort();
    const known = await figures();

    // As it was before there was a list, and nothing is posted since.
    await room.remove('erp_goods_without_cost');
    await room.earlier(60);
    expect(await room.run()).toBeUndefined();
    expect([await listed(), await figures()]).toEqual([all, known]);
    await room.earlier(60);
    const { valued_through } = (await room.itemCosts()).get('DESK')!;
    expect(await room.run()).toBeUndefined();
    expect((await room.itemCosts()).get('DESK')!.valued_through).toEqual(valued_through);

    // And when something newer came in without a cost: then only that would be on it.
    await room.remove('erp_goods_without_cost');
    const third = await room.receive('MAIN', [{ item: 'DESK', quantity: 1 }], { date: day(-2) });
    expect(await room.run()).toBeUndefined();
    expect(await listed()).toEqual([...all, [third.id, 'DESK', 1]].sort());
  });

  it('after an update: what is new counts from its own day, also when that is before the first goods without a cost', async () => {
    await room.receive('MAIN', [{ item: 'DESK', quantity: 4, unit_cost: 25 }], { date: day(-14) });
    await room.issue('MAIN', [{ item: 'DESK', quantity: 2 }], { date: day(-11) });
    await room.receive('MAIN', [{ item: 'DESK', quantity: 10 }], { date: day(-9) });
    await run();
    await room.remove('erp_goods_without_cost');
    await room.earlier(60);
    await room.receive('MAIN', [{ item: 'DESK', quantity: 4, unit_cost: 40 }], { date: day(-12) });
    await run();
    // (4 × 25.00 + 4 × 40.00) / 8 = 32.50, at which 2 left and 10 came in: 16 × 32.50.
    expect((await room.itemCosts()).get('DESK')).toMatchObject({ quantity: 16, value: 520, cost_missing: true });
    expect(await room.rows('erp_goods_without_cost')).toHaveLength(1);
  });

  it('after an update: goods that wait for an exchange rate are listed too', async () => {
    await waiting();
    const listed = async () => (await room.rows('erp_goods_without_cost')).map((row) => [row.source_record, room.codeOf(row.item), Number(row.quantity)]).sort();
    const all = await listed();
    expect(all.map(([, item]) => item).sort()).toEqual(['DESK', 'SCREW']);
    await room.remove('erp_goods_without_cost');
    await room.earlier(60);
    await run();
    expect(await listed()).toEqual(all);
    expect((await room.itemCosts()).get('DESK')).toMatchObject({ value: 800, cost_missing: true, valued_through: null });
  });

  it('EX-03-113: every night an item under Costs missing is tried again, whatever the time of its exchange rate says', async () => {
    await waiting();
    await room.earlier(3 * 24 * 60);
    // The clock of the server that took the rate was days behind, so to a run by day it looks as if the item had been valued with it.
    await room.exchange('EUR', 0.784, T);
    await touched('sys_exchange_rate', ago(4 * 24 * 60), { currency: 'EUR' });
    await touched('erp_item_cost', ago(40), { valued_through: null });
    await run();
    expect((await room.itemCosts()).get('DESK')).toMatchObject({ value: 800, valued_through: null });
    await run('erp_work_out_costs_again');
    expect((await room.itemCosts()).get('DESK')).toMatchObject({ value: 813.61, cost_missing: false, valued_through: expect.anything() });
  });

  it('EX-03-113: an item with goods that wait for an exchange rate does not count as valued, and is by the next run after there is one', async () => {
    await waiting();
    const now = await room.itemCosts();
    expect(now.get('DESK')).toMatchObject({ quantity: 8, value: 800, cost_missing: true, valued_through: null });
    expect(now.get('SCREW')).toMatchObject({ quantity: 5, value: 0, cost_missing: true });
    expect(now.get('SCREW')!.valued_through).not.toBeNull();
    // Without a rate the night changes nothing, and nor does one for another currency. It is looked at once for that, and not by every run from then on.
    await run('erp_work_out_costs_again');
    await room.exchange('KWD', 0.3, day(-300));
    await run();
    expect((await room.itemCosts()).get('DESK')).toMatchObject({ value: 800, valued_through: null });
    await room.earlier(60);
    const looked = async () => (await room.itemCosts()).get('DESK')!.looked_at;
    // A minute before it was looked at counts as after: it is seen only when it is saved, and clocks differ.
    for (const [entered, again] of [[50, false], [41, true], [30, true]] as const) {
      await touched('sys_exchange_rate', ago(entered), { currency: 'KWD' });
      await touched('erp_item_cost', ago(40), { valued_through: null });
      const last = await looked();
      await run();
      expect((await looked()) !== last, String(entered)).toBe(again);
    }
    await room.exchange('EUR', 0.784, T);
    await run();
    const then = await room.itemCosts();
    expect(then.get('DESK')).toMatchObject({ quantity: 8, cost_missing: false, value: 813.61, valued_through: expect.anything() });
  });

  it.each(['wait for it too', 'all went back'])('EX-03-113: an exchange rate entered in the middle of a run counts for the goods of an order that come after it, when those before it %s', async (before) => {
    await room.exchange('EUR', 0.8, day(-200)); // only to confirm it
    const order = await room.confirmed('purchase', { with: 'HOLZ', currency: 'EUR', lines: [{ item: 'DESK', quantity: 10, price: 80 }, { item: 'SCREW', quantity: 10, price: 80 }] });
    // The job reads a thousand items at a time, by their ids. Here it reads one, so that it is known which comes first.
    const [early, late] = ['DESK', 'SCREW'].sort((a, b) => (room.idOf(a) < room.idOf(b) ? -1 : 1));
    const receipts = [];
    for (const item of [early, late]) receipts.push(await room.received({ with: 'HOLZ', date: day(-9), lines: [{ for: order.lines[item === 'DESK' ? 0 : 1], quantity: 10 }] }));
    if (before === 'all went back') await room.cameBack('purchase', receipts[0], { ...room.some(receipts[0], 10), date: day(-8) });
    for (const object of ['erp_value_ledger', 'erp_purchase_order_cost', 'sys_exchange_rate']) await room.remove(object); // as if this was all before costs were kept
    await room.earlier(60);
    const engine = room.stack.kernel.getService<any>('objectql');
    const find = engine.find;
    let entered = false;
    const long = vi.spyOn(engine, 'find').mockImplementation(async function (this: unknown, ...given: any[]) {
      // The first look at what the later item still misses: the earlier one is done, and the order has been looked at for it.
      if (!entered && given[0] === 'erp_value_ledger' && JSON.stringify(given[1]?.where ?? '').includes(room.idOf(late)) && (await room.itemCosts()).get(early)?.quantity != null) {
        entered = true;
        await room.exchange('EUR', 0.784, T);
      }
      if (given[0] === 'erp_item' && given[1]?.limit === 1000) given[1] = { ...given[1], limit: 1 };
      return find.apply(engine, given);
    });
    try {
      await run();
    } finally {
      long.mockRestore();
    }
    expect(entered).toBe(true);
    // The run took long: the earlier item was done well before the rate, and the later one well after it.
    await room.earlier(60);
    await touched('erp_item_cost', ago(50), { item: room.idOf(early) });
    await touched('sys_exchange_rate', ago(40), { currency: 'EUR' });
    await touched('erp_item_cost', ago(30), { item: room.idOf(late) });
    await run();
    // 800.00 EUR at 0.784 EUR for 1 USD.
    expect((await room.itemCosts()).get(late)).toMatchObject({ quantity: 10, cost_missing: false, value: 1020.41, valued_through: expect.anything() });
  });

  /**
   * A run in which somebody enters a rate for EUR before what `at` names. Afterwards it is as if the run had been long: the rate came ten minutes after the job began to look at DESK, and ten minutes before it
   * wrote about it last.
   */
  const rateDuring = async (method: 'find' | 'aggregate' | 'beginTransaction', at: (object: any, query: any) => boolean | Promise<boolean>) => {
    const objectql = room.stack.kernel.getService<any>('objectql');
    const engine = method === 'beginTransaction' ? [...objectql.drivers.values()][0] : objectql;
    const own = engine[method];
    let entered = false;
    const long = vi.spyOn(engine, method).mockImplementation(async function (this: unknown, ...given: any[]) {
      if (!entered && (await at(given[0], given[1]))) {
        entered = true;
        await room.exchange('EUR', 0.784, T);
      }
      return own.apply(engine, given);
    });
    try {
      await run();
    } finally {
      long.mockRestore();
    }
    expect(entered).toBe(true);
    const { looked_at, valued_through } = (await room.itemCosts()).get('DESK')!;
    const [rate] = await room.rows('sys_exchange_rate', { currency: 'EUR' });
    expect(valued_through).toBeNull();
    expect(new Date(looked_at) < new Date(rate.updated_at)).toBe(true);
    await room.earlier(60);
    await touched('sys_exchange_rate', ago(50), { currency: 'EUR' });
    await objectql.update('erp_item_cost', { updated_at: ago(40) }, { multi: true, where: {}, context: { isSystem: true, preserveAudit: true } });
  };

  it('EX-03-113: an exchange rate entered between two orders of one item counts for the first of them by the next run', async () => {
    await room.exchange('EUR', 0.8, day(-200)); // only to confirm them
    for (const ago of [-9, -8]) {
      const order = await room.confirmed('purchase', { with: 'HOLZ', currency: 'EUR', lines: [{ item: 'DESK', quantity: 10, price: 80 }] });
      await room.received({ with: 'HOLZ', date: day(ago), lines: [{ for: order.lines[0], quantity: 10 }] });
    }
    for (const object of ['erp_value_ledger', 'erp_purchase_order_cost', 'sys_exchange_rate']) await room.remove(object); // as if this was all before costs were kept
    await room.earlier(60);
    // Before the job takes the second order.
    const engine = room.stack.kernel.getService<any>('objectql');
    const update = vi.spyOn(engine, 'update');
    const taken = () => update.mock.calls.filter(([object]) => object === 'erp_purchase_order').length;
    try {
      await rateDuring('beginTransaction', () => taken() === 1);
    } finally {
      update.mockRestore();
    }
    expect((await room.itemCosts()).get('DESK')).toMatchObject({ quantity: 20, cost_missing: true });
    await run();
    // 1,600.00 EUR at 0.784 EUR for 1 USD.
    expect((await room.itemCosts()).get('DESK')).toMatchObject({ quantity: 20, cost_missing: false, value: 2040.82, valued_through: expect.anything() });
  });

  it('EX-03-113: an exchange rate entered while an item is looked at in vain counts for it by the next run', async () => {
    await waiting();
    await room.earlier(60);
    await touched('erp_item_cost', ago(40), { valued_through: null }); // after all that was posted
    // A rate for another currency brings it back. Its orders have been gone through when the job asks once more, for it alone, what was posted last.
    await room.exchange('KWD', 0.3, day(-300));
    await rateDuring('aggregate', (object, query) => object === 'erp_value_ledger' && JSON.stringify(query?.where ?? '').includes(room.idOf('DESK')) && !JSON.stringify(query.where).includes(room.idOf('SCREW')));
    await touched('sys_exchange_rate', ago(70), { currency: 'KWD' }); // so that only the rate for EUR brings it back
    expect((await room.itemCosts()).get('DESK')).toMatchObject({ value: 800, cost_missing: true });
    await run();
    expect((await room.itemCosts()).get('DESK')).toMatchObject({ value: 813.61, cost_missing: false, valued_through: expect.anything() });
  });

  it('after an update: an item that waits for an exchange rate, and does not say when it was looked at, is looked at once', async () => {
    await waiting();
    await room.earlier(60);
    await touched('erp_item_cost', null, { valued_through: null });
    const looked = async () => (await room.itemCosts()).get('DESK')!.looked_at;
    expect(await looked()).toBeNull();
    const rows = await room.valueRows();
    await run();
    const first = await looked();
    expect(first).not.toBeNull();
    expect(await room.valueRows()).toEqual(rows);
    expect((await room.itemCosts()).get('DESK')).toMatchObject({ quantity: 8, value: 800, cost_missing: true, valued_through: null });
    await run();
    expect(await looked()).toEqual(first);
  });

  it('EX-03-113: an exchange rate entered between the costs and the margins of a run counts for the next one, though the margins write the item too', async () => {
    await waiting();
    await room.write('erp_item_cost', { id: (await room.itemCosts()).get('DESK')!.id, margins_from: new Date(0).toISOString() });
    await rateDuring('find', (object, query) => object === 'erp_item_cost' && 'margins_from' in (query?.where ?? {}));
    await run();
    expect((await room.itemCosts()).get('DESK')).toMatchObject({ value: 813.61, cost_missing: false, valued_through: expect.anything() });
  });

  it.each(['reversed', 'sent back to its supplier'])('after an update: an item that waits for an exchange rate is worked out from its first day, and a receipt that was %s in a closed month still goes back at what it came in at (rules 77 and 78)', async (how) => {
    // An order in another currency from before costs were kept: it has no cost, and there is no exchange rate for it.
    await room.exchange('EUR', 0.8, day(-200));
    const order = await room.confirmed('purchase', { with: 'HOLZ', currency: 'EUR', lines: [{ item: 'DESK', quantity: 10, price: 80 }] });
    for (const object of ['erp_purchase_order_cost', 'sys_exchange_rate']) await room.remove(object);
    await room.receive('MAIN', [{ item: 'DESK', quantity: 10, unit_cost: 10 }], { date: day(-9) });
    const others = () => room.receive('MAIN', [{ item: 'DESK', quantity: 10, unit_cost: 40 }], { date: day(-6) });
    if (how === 'reversed') {
      const wrong = await room.receive('MAIN', [{ item: 'DESK', quantity: 10, unit_cost: 20 }], { date: day(-8) });
      await others();
      expect(await room.press('erp_stock_movement', 'erp_reverse_movement', wrong.id, 'manager', { movement_date: day(-5) })).toMatchObject({ ok: true });
    } else {
      const bought = await room.confirmed('purchase', { with: 'MILL', lines: [{ item: 'DESK', quantity: 10, price: 20 }] });
      const wrong = await room.received({ with: 'MILL', date: day(-8), lines: [{ for: bought.lines[0], quantity: 10 }] });
      await others();
      await room.cameBack('purchase', wrong, { ...room.some(wrong, 10), date: day(-5) });
    }
    await room.earlier(10);
    await run();
    const desk = async () => { const cost = (await room.itemCosts()).get('DESK')!; return [Number(cost.quantity), Number(cost.value), cost.valued_through == null]; };
    // What goes back came in at 10.00 apiece, the average without it, so 30 were worth 600.00, and it goes back at 100.00: 20 are worth 500.00.
    expect(await desk()).toEqual([20, 500, false]);
    await room.stack.seed('erp_accounts_closing', [{ closed_through: day(-4) }]);
    try {
      // The goods of the order come without a cost, at the average of 25.00, and the item does not count as valued.
      await room.received({ with: 'HOLZ', date: day(-2), lines: [{ for: order.lines[0], quantity: 10 }] });
      await room.earlier(10);
      await run(IN_PARTS);
      expect(await desk()).toEqual([30, 750, true]);
      // So the next run begins with its first day, and takes the closed month in stretches. One piece leaves at 25.00.
      await room.issue('MAIN', [{ item: 'DESK', quantity: 1 }], { date: day(-1) });
      await room.earlier(10);
      await run(IN_PARTS);
      expect(await desk()).toEqual([29, 725, true]);
      // Nothing of the closed month has another value on the first open day.
      expect((await room.rows('erp_value_ledger', { kind: 'average' })).filter((row) => new Date(row.value_date).toISOString().slice(0, 10) === day(-3))).toEqual([]);
    } finally {
      await room.remove('erp_accounts_closing');
    }
  });

  it('an item with very many rows that still has no exchange rate is not counted as one at which runs ended', async () => {
    await waiting();
    await room.exchange('KWD', 0.3, day(-300));
    // Each time a rate of another currency has changed, so it is looked at once more. After two runs that ended at it, the third would leave it out and name it.
    for (let i = 0; i < 3; i++) {
      await room.earlier(60);
      await touched('sys_exchange_rate', ago(0), { currency: 'KWD' });
      const last = (await room.itemCosts()).get('DESK')!.looked_at;
      await run(IN_PARTS);
      const now = (await room.itemCosts()).get('DESK')!;
      expect([Number(now.runs_ended ?? 0), now.valued_through, now.looked_at === last]).toEqual([0, null, false]);
    }
  });

  it('what is posted while an item is being valued waits for the next run', async () => {
    await room.receive('MAIN', [{ item: 'DESK', quantity: 10, unit_cost: 5 }]);
    const { id } = await room.receive('MAIN', [{ item: 'DESK', quantity: 10, unit_cost: 7 }]);
    const engine = room.stack.kernel.getService<any>('objectql');
    const find = engine.find;
    // The job had read the stock ledger just before that receipt was posted, and reads its value rows after.
    const early = vi.spyOn(engine, 'find').mockImplementation(async function (this: unknown, ...given: any[]) {
      const rows = await find.apply(engine, given);
      return given[0] === 'erp_stock_ledger' ? rows.filter((row: any) => row.source_record !== id) : rows;
    });
    try {
      await run();
    } finally {
      early.mockRestore();
    }
    expect((await room.itemCosts()).get('DESK')).toMatchObject({ quantity: 10, value: 50 });
    await run();
    expect((await room.itemCosts()).get('DESK')).toMatchObject({ quantity: 20, value: 120 });
  });

  it('an item that cannot be valued stays as it was, the others are valued, and the run has failed', async () => {
    await room.receive('MAIN', [{ item: 'DESK', quantity: 10, unit_cost: 5 }, { item: 'SCREW', quantity: 100, unit_cost: 1 }]);
    await room.issue('MAIN', [{ item: 'DESK', quantity: 4 }, { item: 'SCREW', quantity: 10 }]);
    const engine = room.stack.kernel.getService<any>('objectql');
    const update = engine.update;
    const desk = room.idOf('DESK');
    // The last write of the item: what was written before it has to go too.
    const broken = vi.spyOn(engine, 'update').mockImplementation(function (this: unknown, ...given: any[]) {
      if (given[0] === 'erp_item_cost' && given[1]?.valued_through && given[1].quantity === 6) throw new Error('the disk is full');
      return update.apply(engine, given);
    });
    try {
      expect(await room.run()).toContain('the disk is full');
    } finally {
      broken.mockRestore();
    }
    const now = await room.itemCosts();
    expect(now.get('DESK')!.valued_through).toBeNull();
    expect(now.get('SCREW')).toMatchObject({ quantity: 90, value: 90 });
    expect(await averages()).toEqual([-10]);
    expect(await room.run()).toBeUndefined();
    expect((await room.itemCosts()).get('DESK')).toMatchObject({ item: desk, quantity: 6, value: 30 });
  });

  it('an item at which two runs ended keeps no other from its cost, the run says which one it is, and the run of the night tries it again', async () => {
    const both = [{ item: 'DESK', quantity: 10, unit_cost: 5 }, { item: 'SCREW', quantity: 100, unit_cost: 1 }];
    await room.receive('MAIN', both, { date: day(-5) });
    await run();
    await room.earlier(10);
    await room.receive('MAIN', both, { date: day(-4) });
    const ended = async (runs_ended: number) => room.write('erp_item_cost', { id: (await room.itemCosts()).get('DESK')!.id, runs_ended });
    const values = async () => { const costs = await room.itemCosts(); return ['DESK', 'SCREW'].map((item) => Number(costs.get(item)!.value)); };
    await ended(2);
    for (let i = 0; i < 2; i++) {
      expect(await room.run()).toContain('The cost of DESK was not worked out');
      expect(await values()).toEqual([50, 200]);
    }
    await run('erp_work_out_costs_again');
    expect(await values()).toEqual([100, 200]);
    expect((await room.itemCosts()).get('DESK')).toMatchObject({ runs_ended: null });
    // After one it is tried by the next run.
    await room.earlier(10);
    await room.receive('MAIN', both, { date: day(-3) });
    await ended(1);
    await run();
    expect(await values()).toEqual([150, 300]);
  });

  it('a try of the night that fails is counted too, so the item is not before the others every night', async () => {
    const received = () => room.receive('MAIN', [{ item: 'DESK', quantity: 10, unit_cost: 5 }]);
    await received();
    await run();
    const { id } = (await room.itemCosts()).get('DESK')!;
    await room.write('erp_item_cost', { id, runs_ended: 2 });
    await received();
    const engine = room.stack.kernel.getService<any>('objectql');
    const { update } = engine;
    const broken = vi.spyOn(engine, 'update').mockImplementation(function (this: unknown, ...given: any[]) {
      if (given[0] === 'erp_item_cost' && given[1]?.valued_through) throw new Error('the disk is full');
      return update.apply(engine, given);
    });
    try {
      expect(await room.run('erp_work_out_costs_again')).toContain('The cost of DESK was not worked out: the disk is full');
    } finally {
      broken.mockRestore();
    }
    expect((await room.itemCosts()).get('DESK')).toMatchObject({ value: 50, runs_ended: 3 });
    await run('erp_work_out_costs_again');
    expect((await room.itemCosts()).get('DESK')).toMatchObject({ value: 100, runs_ended: null });
  });

  it('a run of the night whose time is over tries one item at which runs ended all the same, and names the others', async () => {
    const received = () => room.receive('MAIN', [{ item: 'DESK', quantity: 10, unit_cost: 5 }, { item: 'SCREW', quantity: 100, unit_cost: 1 }], { date: day(-5) });
    await received();
    await run();
    await room.earlier(10);
    await received();
    for (const [code, runs_ended] of [['DESK', 2], ['SCREW', 3]] as const) await room.write('erp_item_cost', { id: (await room.itemCosts()).get(code)!.id, runs_ended });
    // Its time is over before it has met any item.
    expect(await room.run(NO_TIME)).toContain('The cost of SCREW was not worked out: No time was left for it.');
    expect((await room.itemCosts()).get('DESK')).toMatchObject({ value: 100, runs_ended: null });
    expect((await room.itemCosts()).get('SCREW')).toMatchObject({ value: 100, runs_ended: 3 });
    await run('erp_work_out_costs_again');
    expect((await room.itemCosts()).get('SCREW')).toMatchObject({ value: 200, runs_ended: null });
    expect(await room.run(NO_TIME)).toBeUndefined();
  });

  it('counts a run for an item with very many rows before it values it, and not when it could go on after a failure', async () => {
    for (const date of [day(-5), day(-4), day(-3)]) await room.receive('MAIN', [{ item: 'DESK', quantity: 10, unit_cost: 5 }], { date });
    await room.receive('MAIN', [{ item: 'SCREW', quantity: 100, unit_cost: 1 }]);
    const engine = room.stack.kernel.getService<any>('objectql');
    const { update } = engine;
    const counted: unknown[] = [];
    const broken = vi.spyOn(engine, 'update').mockImplementation(function (this: unknown, ...given: any[]) {
      if (given[0] === 'erp_item_cost' && given[1]?.runs_ended != null) counted.push(given[1].runs_ended);
      if (given[0] === 'erp_item_cost' && given[1]?.valued_through && given[1].quantity === 30) throw new Error('the disk is full');
      return update.apply(engine, given);
    });
    try {
      expect(await room.run(IN_PARTS)).toContain('The cost of DESK was not worked out: the disk is full');
    } finally {
      broken.mockRestore();
    }
    expect(counted).toEqual([1, 0]);
    // One that ends from outside takes nothing back: the count is there before the item is worked out, and stays.
    let ended = false;
    const dead = vi.spyOn(engine, 'update').mockImplementation(function (this: unknown, ...given: any[]) {
      ended ||= given[0] === 'erp_item_cost' && Boolean(given[1]?.valued_through) && given[1].quantity === 30;
      if (ended && given[0] === 'erp_item_cost') throw new Error('nobody is there any more');
      return update.apply(engine, given);
    });
    try {
      await room.run(IN_PARTS);
    } finally {
      dead.mockRestore();
    }
    expect((await room.itemCosts()).get('DESK')).toMatchObject({ runs_ended: 1 });
    expect(await room.run(IN_PARTS)).toBeUndefined();
    expect((await room.itemCosts()).get('DESK')).toMatchObject({ quantity: 30, value: 150, runs_ended: null });
  });

  it.each([[{ DESK: 2, SCREW: 3, OIL: 4 }], [{ DESK: 4, SCREW: 3, OIL: 2 }]])('at night takes the items at which runs ended after everything else, those with the fewest first: %o', async (ended: Record<string, number>) => {
    const received = async () => { for (const item of ['DESK', 'SCREW', 'OIL', 'LEG']) await room.receive('MAIN', [{ item, quantity: 10, unit_cost: 5 }]); };
    await received();
    expect(await room.run()).toBeUndefined();
    const ids = new Map([...(await room.itemCosts())].map(([code, { id }]) => [id as string, code!] as const));
    for (const [id, code] of ids) if (ended[code]) await room.write('erp_item_cost', { id, runs_ended: ended[code] });
    await received();
    const engine = room.stack.kernel.getService<any>('objectql');
    const { update } = engine;
    const valued: unknown[] = [];
    const seen = vi.spyOn(engine, 'update').mockImplementation(function (this: unknown, ...given: any[]) {
      if (given[0] === 'erp_item_cost' && given[1]?.valued_through) valued.push(ids.get(given[2]?.where?.id));
      return update.apply(engine, given);
    });
    try {
      expect(await room.run('erp_work_out_costs_again')).toBeUndefined();
    } finally {
      seen.mockRestore();
    }
    expect(valued).toEqual(['LEG', ...Object.keys(ended).sort((a, b) => ended[a]! - ended[b]!)]);
    for (const code of Object.keys(ended)) expect((await room.itemCosts()).get(code)).toMatchObject({ quantity: 20, value: 100, runs_ended: null });
  });
});

describe('The costing job where the server sets the currency', () => {
  let room: Costingroom;
  const engine = () => room.stack.kernel.getService<any>('objectql');
  beforeAll(async () => {
    vi.stubEnv('OS_LOCALIZATION_CACHE_TTL_MS', '0'); // What the platform tells follows the variable at once.
    room = await openCosting();
  });
  afterAll(async () => {
    await room?.close();
    vi.unstubAllEnvs();
  });
  beforeEach(async () => {
    vi.stubEnv('OS_LOCALIZATION_CURRENCY', undefined);
    await room.start();
    await engine().delete('sys_setting', { where: { namespace: 'localization', key: 'currency' }, multi: true, context: { isSystem: true } });
  });
  // Posted before the company had a currency, so nobody but the job values it.
  const received = async () => {
    await room.receive('MAIN', [{ item: 'DESK', quantity: 3, unit_cost: 1.25 }]);
    expect(await values()).toEqual([]);
  };
  const values = async () => (await room.rows('erp_item_cost')).map(({ item, value }) => [room.codeOf(item), Number(value)]);
  const chosen = async (value: string) => {
    const [{ organization_id }] = await room.rows('erp_warehouse');
    await room.stack.seed('sys_setting', [{ namespace: 'localization', key: 'currency', scope: 'tenant', value, organization_id }]);
  };

  it.each([['no other one is chosen', null], ['the setting names another one', 'USD']])('by OS_LOCALIZATION_CURRENCY it works in that one, where %s', async (_where, setting) => {
    await received();
    vi.stubEnv('OS_LOCALIZATION_CURRENCY', 'JPY');
    if (setting) await chosen(setting);
    expect(await room.run()).toBeUndefined();
    expect(await values()).toEqual([['DESK', 4]]); // 3.75, and the yen has no decimals.
  });

  // Last, because the platform remembers the currency from the first exchange rate on.
  it('in the currency that the platform remembers, once the variable is taken away and none is chosen', async () => {
    vi.stubEnv('OS_LOCALIZATION_CURRENCY', 'JPY');
    await room.exchange('EUR', 0.006, day(-1));
    vi.stubEnv('OS_LOCALIZATION_CURRENCY', undefined);
    // A job asks for no organization, and is told that of the only one.
    await expect.poll(async () => (await room.stack.kernel.getService<any>('settings').get('localization', 'currency', {})).value).toBe('JPY');
    // Beneath the hook, which knows the currency of the person who posts.
    await room.receive('MAIN', [{ item: 'DESK', quantity: 3, unit_cost: 1.25 }]);
    await room.remove('erp_value_ledger');
    await room.remove('erp_item_cost');
    expect(await room.run()).toBeUndefined();
    expect(await values()).toEqual([['DESK', 4]]);
  });
});
