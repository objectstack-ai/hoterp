import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { day } from '../fixtures/stock-company';
import { openCosting, type Costingroom } from './costing-room';

/** Rules 77 to 81 of docs/stages/03/design.md in the app: what the costing job reads and writes. How the average is worked out is in average-days.test.ts, with more of the examples. */
describe('What an item costs on average', () => {
  let room: Costingroom;
  const T = day(0);
  beforeAll(async () => {
    room = await openCosting();
    await room.currency('USD');
  });
  afterAll(() => room?.close());
  beforeEach(async () => {
    await room.start();
    await room.remove('erp_accounts_closing');
    closed = false;
  });
  let closed = false;
  afterEach(async () => {
    await room.addsUp();
    await room.valuesAddUp();
    if (closed) return;
    // Everything is still the same when all of it is worked out at once, however often the job ran before.
    const rows = await averages();
    await room.remove('erp_value_ledger', { kind: 'average' });
    await room.remove('erp_item_cost');
    await run();
    expect(await averages()).toEqual(rows);
  });
  const run = async () => expect(await room.run()).toBeUndefined();
  const desk = async () => {
    const cost = (await room.itemCosts()).get('DESK')!;
    return [Number(cost.quantity), Number(cost.value), cost.cost_missing];
  };
  /** By ledger row and day, what the job has written. */
  const averages = async () => {
    const sums = new Map<string, number>();
    for (const row of await room.rows('erp_value_ledger', { kind: 'average' })) {
      const key = `${row.stock_ledger} ${new Date(row.value_date).toISOString().slice(0, 10)}`;
      sums.set(key, Math.round(((sums.get(key) ?? 0) + Number(row.amount)) * 100) / 100);
    }
    return Object.fromEntries([...sums].filter(([, amount]) => amount).sort());
  };
  const receive = (date: string, quantity: number, unit_cost: number | null, more = {}, warehouse = 'MAIN') => room.receive(warehouse, [{ item: 'DESK', quantity, ...(unit_cost !== null && { unit_cost }) }], { date, ...more });
  const issue = (date: string, quantity: number, warehouse = 'MAIN') => room.issue(warehouse, [{ item: 'DESK', quantity }], { date });
  const reverse = async (movement: { id: string }, movement_date: string) => {
    const answer = await room.press('erp_stock_movement', 'erp_reverse_movement', movement.id, 'manager', { movement_date });
    expect(answer).toMatchObject({ ok: true });
    return answer.data as { id: string };
  };

  it('a cost that is set while the job values the item changes no day before its own', async () => {
    const receipt = await receive(day(-5), 10, 10);
    await room.earlier(10);
    await run();
    await room.earlier(10);
    const issued = await issue(day(-3), 2);
    const [{ id: movement_line }] = await room.rows('erp_stock_movement_line', { stock_movement: receipt.id });
    expect(await room.postEntry(await room.entered({ kind: 'set_cost', entry_date: T }, [{ movement_line, unit_cost: 12 }]), 'manager')).toMatchObject({ ok: true });
    // The job asks from which day on something is new, and is answered as just before that entry was posted. What it reads after that has the entry.
    const engine = room.stack.kernel.getService<any>('objectql');
    const { aggregate } = engine;
    let asked = 0;
    const early = vi.spyOn(engine, 'aggregate').mockImplementation(async (...asks: any[]) => {
      if (!JSON.stringify(asks).includes('"earliest"')) return aggregate.apply(engine, asks);
      asked++;
      return [{ earliest: null }];
    });
    await run().finally(() => early.mockRestore());
    expect([asked, await room.worth(issued.id, day(-3)), await room.worth(issued.id, T)]).toEqual([1, -20, -20]);
    await run();
    expect([await room.worth(issued.id, day(-3)), await room.worth(issued.id, day(-1)), await room.worth(issued.id, T), await desk()]).toEqual([-20, -20, -24, [8, 96, false]]);
  });

  it('EX-03-47, EX-03-70: the average of what there is, and what is posted later is new', async () => {
    await receive(day(-10), 10, 100);
    await receive(day(-5), 10, 130);
    const first = await issue(day(-3), 5);
    await run();
    expect([await room.worth(first.id, T), await desk()]).toEqual([-575, [15, 1725, false]]);
    const [row] = await room.rows('erp_value_ledger', { kind: 'average' });
    const [ledger] = await room.rows('erp_stock_ledger', { source_record: first.id });
    expect(row).toMatchObject({
      quantity: -5, expected: false, stock_ledger: ledger.id, item: ledger.item, unit: ledger.unit, ledger_date: ledger.ledger_date, value_date: ledger.ledger_date, posted_by: null,
      source_object: 'erp_stock_movement', source_record: first.id, source_line: ledger.source_line, source_line_number: 1, source_document_number: ledger.source_document_number,
    });
    const second = await issue(T, 10);
    await run();
    expect([await room.worth(second.id, T), await desk()]).toEqual([-1150, [5, 575, false]]);
  });

  it('EX-03-50: one average for all warehouses, and a transfer changes nothing', async () => {
    await receive(day(-4), 10, 10);
    await receive(day(-4), 10, 20, {}, 'SHOP');
    const moved = await room.moved({ type: 'transfer', from: 'SHOP', to: 'MAIN', date: day(-3), lines: [{ item: 'DESK', quantity: 5 }] });
    const out = await issue(day(-2), 10);
    await run();
    expect([await room.worth(out.id, T), await desk()]).toEqual([-150, [10, 150, false]]);
    expect(await room.rows('erp_value_ledger', { source_record: moved.id })).toEqual([]);
    const { last_value, last_quantity, last_known, average } = (await room.itemCosts()).get('DESK')!;
    expect([last_value, last_quantity, last_known, average]).toEqual([300, 20, 15, 15]); // before the issue of that day
    // Later nothing is new but a transfer.
    await room.earlier(10);
    await run();
    await room.moved({ type: 'transfer', from: 'MAIN', to: 'SHOP', date: T, lines: [{ item: 'DESK', quantity: 1 }] });
    await run();
    expect((await room.itemCosts()).get('DESK')).toMatchObject({ value: 150, quantity: 10, last_value: 300, last_quantity: 20 });
  });

  it('EX-03-57: a receipt that is reversed counts no more from the day of its reversal', async () => {
    await receive(day(-9), 10, 10);
    const wrong = await receive(day(-6), 10, 1000);
    const out = await issue(day(-5), 5);
    await run();
    expect(await room.worth(out.id, T)).toBe(-2525);
    const reversal = await reverse(wrong, day(-3));
    await run();
    expect(await desk()).toEqual([5, 50, false]);
    expect([await room.worth(out.id, day(-4)), await room.worth(out.id, T), await room.worth(wrong.id, T), await room.worth(reversal.id, T)]).toEqual([-2525, -50, 100, -100]);
  });

  it('EX-03-58, EX-03-90, EX-03-119: what goes back to a supplier takes its price with it, and brings it again', async () => {
    const old = await receive(day(-9), 10, 10);
    const order = await room.confirmed('purchase', { with: 'MILL', lines: [{ item: 'DESK', quantity: 10, price: 20 }] });
    const bought = await room.received({ with: 'MILL', date: day(-5), lines: [{ for: order.lines[0], quantity: 10 }] });
    await receive(day(-4), 10, 40);
    await run();
    const back = await room.cameBack('purchase', bought, { ...room.some(bought, 5), date: day(-3) });
    await run();
    expect([await room.worth(back.id, T), await desk()]).toEqual([-111.11, [25, 555.56, false]]);
    await room.reversed('purchase', back, { receipt_date: day(-2) });
    await run();
    expect(await desk()).toEqual([30, 700, false]);
    expect(await room.worth(old.id, T)).toBe(100);
  });

  it('EX-03-59, EX-03-60, EX-03-119: a customer brings goods back at what they left at', async () => {
    await receive(day(-10), 10, 100);
    const order = await room.confirmed('sales', { with: 'NORTH', lines: [{ item: 'DESK', quantity: 4, price: 300 }] });
    const delivery = await room.delivered({ with: 'NORTH', date: day(-8), lines: [{ for: order.lines[0], quantity: 4 }] });
    await receive(day(-7), 6, 260);
    await run();
    const back = await room.cameBack('sales', delivery, { ...room.some(delivery, 2), date: day(-5) });
    await run();
    expect([await room.worth(back.id, T), await desk()]).toEqual([200, [14, 2360, false]]);
    // The delivery comes to cost something else, and with it what came back, although nothing was posted about either.
    await receive(day(-9), 10, 200);
    await run();
    expect([await room.worth(delivery.id, T), await room.worth(back.id, T)]).toEqual([-600, 300]);
    const other = await room.cameBack('sales', delivery, { ...room.some(delivery, 1), date: day(-4) });
    await room.reversed('sales', back, { delivery_date: day(-3) });
    await run();
    expect([await room.worth(other.id, T), await room.worth(back.id, day(-4)), await room.worth(back.id, T)]).toEqual([150, 300, 360]); // a return that is reversed is worth the average of its day
  });

  it('EX-03-191: a return that is taken back after the average has moved', async () => {
    await receive(day(-10), 10, 10);
    const order = await room.confirmed('sales', { with: 'NORTH', lines: [{ item: 'DESK', quantity: 4, price: 300 }] });
    const delivery = await room.delivered({ with: 'NORTH', date: day(-8), lines: [{ for: order.lines[0], quantity: 4 }] });
    await receive(day(-6), 6, 20);
    const back = await room.cameBack('sales', delivery, { ...room.some(delivery, 2), date: day(-6) });
    await run();
    expect([await room.worth(delivery.id, T), await room.worth(back.id, T), await desk()]).toEqual([-40, 20, [14, 200, false]]);
    const reversal = await room.reversed('sales', back, { delivery_date: day(-3) });
    await run();
    expect([await room.worth(back.id, day(-4)), await room.worth(back.id, day(-3)), await room.worth(reversal.id, T), await desk()]).toEqual([20, 30, -30, [12, 180, false]]);
  });

  it('EX-03-61, EX-03-88: a count finds goods at the average, at the last one there was, or at nothing', async () => {
    const counted = async (quantity: number) => {
      const count = await room.startCount('MAIN');
      await room.add(count.id, 'DESK', quantity);
      expect(await room.postCount(count.id)).toMatchObject({ ok: true });
      return count.id;
    };
    await receive(day(-9), 10, 10);
    const more = await counted(12);
    await run();
    expect([await room.worth(more, T), await desk()]).toEqual([20, [12, 120, false]]);
    // Nothing is left on the day before, and that average is still known.
    await room.start();
    await receive(day(-5), 10, 10);
    await issue(day(-5), 10);
    await run();
    const again = await counted(2);
    await run();
    expect([await room.worth(again, T), await desk()]).toEqual([20, [2, 20, false]]);
    await room.start();
    const nothing = await counted(2);
    await run();
    expect([await room.worth(nothing, T), await desk()]).toEqual([0, [2, 0, true]]);
  });

  it('EX-03-130: goods found without a count come in at the average, and are not listed', async () => {
    await receive(day(-5), 10, 10);
    const found = await receive(T, 2, null, { reason: 'found' });
    await run();
    expect([await room.worth(found.id, T), await desk()]).toEqual([20, [12, 120, false]]);
  });

  it('EX-03-67, EX-03-86, EX-03-105: an issue or a receipt that is entered late counts from its day', async () => {
    await receive(day(-20), 10, 10);
    const out = await issue(day(-15), 5);
    await run();
    await receive(day(-18), 10, 16);
    await run();
    expect(await room.worth(out.id, day(-15))).toBe(-65);
    const late = await issue(day(-19), 1);
    await run();
    expect([await room.worth(late.id, T), await room.worth(out.id, day(-15))]).toEqual([-10, -65.79]);
  });

  it('EX-03-62: goods without a cost are worth nothing while there are no others, and their item is listed', async () => {
    const without = await receive(day(-10), 10, null);
    const out = await issue(day(-5), 4);
    await run();
    expect([await room.worth(without.id, T), await room.worth(out.id, T), await desk()]).toEqual([0, 0, [6, 0, true]]);
    await receive(day(-4), 6, 20);
    await run();
    expect([await room.worth(out.id, T), await desk()]).toEqual([0, [12, 120, true]]);
  });

  it('EX-03-68: nothing is dated in a month that is closed for accounts', async () => {
    await receive(day(-20), 10, 10);
    const out = await issue(day(-15), 5);
    await run();
    await room.stack.seed('erp_accounts_closing', [{ closed_through: day(-10) }]);
    closed = true; // what is written there now would not be written again
    // Stock is closed on its own, so the goods can still come in with an earlier date.
    await receive(day(-18), 10, 16);
    await run();
    expect([await room.worth(out.id, day(-10)), await room.worth(out.id, day(-9))]).toEqual([-50, -65]);
  });

  it('rule 78: an item opens on the goods that nobody knows a cost of, and only while that is so', async () => {
    const missing = async () => (await room.rows('erp_goods_without_cost')).map((row) => [row.source_document_number, row.ledger_date.slice(0, 10), Number(row.quantity), row.reason, row.source_line_number]).sort();
    const known = await receive(day(-9), 2, 3.335);
    const order = await room.confirmed('purchase', { with: 'MILL', lines: [{ item: 'DESK', quantity: 10, price: null }] });
    const receipt = await room.received({ with: 'MILL', date: day(-8), lines: [{ for: order.lines[0], quantity: 10 }] });
    const opening = await receive(day(-7), 1, null);
    const [first] = await room.rows('erp_stock_movement', { id: opening.id });
    await run();
    expect(await missing()).toEqual([[receipt.number, day(-8), 10, 'purchase', 1], [first.movement_number, day(-7), 1, first.reason, 1]]);
    const back = await room.cameBack('purchase', receipt, { ...room.some(receipt, 3, false), date: day(-5) });
    await run();
    // EX-03-121: 7 of them stay.
    expect(await missing()).toEqual([[receipt.number, day(-8), 7, 'purchase', 1], [first.movement_number, day(-7), 1, first.reason, 1]]);
    const [row] = await room.rows('erp_goods_without_cost', { source_record: receipt.id });
    expect(row).toMatchObject({ source_object: 'erp_purchase_receipt', item_cost: (await room.itemCosts()).get('DESK')!.id });
    const [{ id: movement_line }] = await room.rows('erp_stock_movement_line', { stock_movement: opening.id });
    expect(await room.postEntry(await room.entered({ kind: 'set_cost', entry_date: day(-7) }, [{ movement_line, unit_cost: 4 }]), 'manager')).toMatchObject({ ok: true });
    await run();
    expect(await missing()).toEqual([[receipt.number, day(-8), 7, 'purchase', 1]]);
    expect((await desk())[2]).toBe(true);
    await room.confirmedAgain(order, order.lines[0], { price: 5 });
    await run();
    expect([await missing(), (await desk())[2]]).toEqual([[], false]);
    expect([known.id, back.id].every(Boolean)).toBe(true);
  });

  it('what is valued after its month was closed counts in full from the first open day on', async () => {
    await receive(day(-20), 10, 10);
    await run();
    await room.earlier(10);
    const late = await issue(day(-15), 2);
    await room.stack.seed('erp_accounts_closing', [{ closed_through: day(-10) }]);
    closed = true;
    await run();
    expect([await room.worth(late.id, day(-10)), await room.worth(late.id, day(-9))]).toEqual([0, -20]);
    // Each is the only thing that is new when the job runs, and the first of them is on the day on which that cost is dated.
    const others = [];
    for (const on of [-9, -2]) {
      await room.earlier(10);
      others.push(await issue(day(on), 2));
      await run();
    }
    expect([...(await Promise.all([late, ...others].map(({ id }) => room.worth(id, T)))), await desk()]).toEqual([-20, -20, -20, [4, 40, false]]);
  });
});
