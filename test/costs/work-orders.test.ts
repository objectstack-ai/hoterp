import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { day } from '../fixtures/stock-company';
import { issueRoom } from '../making/issues/issues';
import { workshop } from '../making/workshop';
import { openCosting } from './costing-room';

/** Rule 129 of docs/stages/04/design.md in the app: what comes back from a work order comes in at what it had left at. How that is shared is in average-days.test.ts, with more cases. */
describe('What material costs that comes back from a work order', () => {
  const open = async () => {
    const room = await openCosting();
    const shop = { ...room, ...workshop(room) };
    return { ...shop, ...issueRoom(shop), stock: room };
  };
  let room: Awaited<ReturnType<typeof open>>;
  const T = day(0);
  beforeAll(async () => {
    room = await open();
    await room.currency('USD');
  });
  afterAll(() => room?.close());
  beforeEach(() => room.start());
  afterEach(async () => {
    await room.addsUp();
    await room.workAddsUp();
    // Everything is still the same when all of it is worked out at once, however often the job ran before.
    const rows = await averages();
    await room.remove('erp_value_ledger', { kind: 'average' });
    await room.remove('erp_item_cost');
    await run();
    expect(await averages()).toEqual(rows);
  });
  const run = async () => expect(await room.run()).toBeUndefined();
  /** The next run finds only what is posted from now on. */
  const ran = async () => {
    await room.earlier(10);
    await run();
    await room.earlier(10);
  };
  const averages = async () => {
    const sums = new Map<string, number>();
    for (const row of await room.rows('erp_value_ledger', { kind: 'average' })) {
      const key = `${row.stock_ledger} ${String(new Date(row.value_date).toISOString()).slice(0, 10)}`;
      sums.set(key, Math.round(((sums.get(key) ?? 0) + Number(row.amount)) * 100) / 100);
    }
    return Object.fromEntries([...sums].filter(([, amount]) => amount).sort());
  };
  const good = async (answer: ReturnType<typeof room.press>) => {
    const { ok, code, message, data } = await answer;
    expect(ok, `${code} ${message}`).toBe(true);
    return data?.result ?? data;
  };
  const released = async (values: { bill?: string } = {}) => {
    const { id } = await room.draftWorkOrder({ product: 'DESK', quantity: 10, ...values });
    await good(room.press('erp_work_order', 'erp_release_work_order', id, 'production'));
    return id;
  };
  const receive = (date: string, item: string, quantity: number, unit_cost: number, batch?: string) => room.receive('MAIN', [{ item, quantity, unit_cost, ...(batch && { batch }) }], { date });
  const value = async (item: string) => {
    const cost = (await room.itemCosts()).get(item)!;
    return [Number(cost.quantity), Number(cost.value), cost.cost_missing];
  };

  it.each([['in one return', [7], [18]], ['in two', [5, 2], [14, 4]]])('EX-04-131: legs of today and of yesterday, %s', async (_how, quantities, worth) => {
    const order = await released();
    await receive(day(-1), 'LEG', 20, 2);
    await room.issued(order, [{ item: 'LEG', quantity: 6 }], { date: day(-1) });
    await ran();
    await receive(T, 'LEG', 17, 4);
    const today = await room.issued(order, [{ item: 'LEG', quantity: 4 }]);
    const returns = [];
    for (const quantity of quantities) returns.push(await room.returned(order, [{ item: 'LEG', quantity }]));
    await run();
    expect([await room.worth(today, T), ...(await Promise.all(returns.map((id) => room.worth(id, T))))]).toEqual([-12, ...worth]);
    expect(await value('LEG')).toEqual([34, 102, false]);
  });

  it('EX-04-108: the glue came back, and each batch at what that batch had left at', async () => {
    const order = await released();
    for (const batch of ['L1', 'L2']) await room.batch('GLUE', batch, day(30));
    await receive(day(-3), 'GLUE', 10, 4, 'L1');
    await room.issued(order, [{ item: 'GLUE', quantity: 2.5, batch: 'L1' }], { date: day(-3) }); // 10.00
    await receive(day(-2), 'GLUE', 7.5, 6, 'L2'); // 75.00 for 15
    await room.issued(order, [{ item: 'GLUE', quantity: 2, batch: 'L2' }], { date: day(-2) }); // 10.00
    await ran();
    const back = await room.returned(order, [{ item: 'GLUE', quantity: 2.5, batch: 'L1' }, { item: 'GLUE', quantity: 1, batch: 'L2' }], { date: day(-1) });
    await run();
    expect([await room.worth(back, T, 1), await room.worth(back, T, 2)]).toEqual([10, 5]);
    expect(await value('GLUE')).toEqual([16.5, 80, false]);
  });

  it('what a report took counts too, until the report is reversed', async () => {
    const bill = await room.draftBill({ item: 'DESK', makes: 1, lines: [{ item: 'LEG', quantity: 4, how_taken: 'when_reported' }], operations: [{ operation_number: 10, name: 'Assemble', reported: true }] });
    await good(room.press('erp_bill_of_materials', 'erp_activate_bill', bill.id, 'production'));
    const order = await released({ bill: bill.id });
    await receive(day(-6), 'LEG', 20, 2);
    const [operation] = await room.rows('erp_work_order_operation', { work_order: order });
    const report = await room.create('shopFloor', 'erp_production_report', { work_order: order, operation: operation.id, good_quantity: 2, report_date: day(-5) });
    await good(room.press('erp_production_report', 'erp_post_production_report', report.id, 'shopFloor')); // 8 legs, 16.00
    await receive(day(-4), 'LEG', 12, 4); // 72.00 for 24
    await room.issued(order, [{ item: 'LEG', quantity: 2 }], { date: day(-4) }); // 6.00
    const back = await room.returned(order, [{ item: 'LEG', quantity: 2 }], { date: day(-3) }); // 22.00 × 2 ÷ 10
    await ran();
    expect(await room.worth(back, T)).toBe(4.4);
    await good(room.press('erp_production_report', 'erp_reverse_production_report', report.id, 'production', { report_date: day(-1) }));
    await run();
    expect([await room.worth(back, day(-2)), await room.worth(back, T)]).toEqual([4.4, 6]); // all that the order used is the issue of 6.00
    expect(await value('LEG')).toEqual([32, 88, false]); // all that was bought
  });

  it('an issue that is reversed counts no more in what had come back from it', async () => {
    const order = await released();
    await receive(day(-9), 'LEG', 10, 2);
    const wrong = await room.issued(order, [{ item: 'LEG', quantity: 10 }], { date: day(-9) });
    await receive(day(-8), 'LEG', 10, 4);
    await room.issued(order, [{ item: 'LEG', quantity: 10 }], { date: day(-8) });
    const back = await room.returned(order, [{ item: 'LEG', quantity: 10 }], { date: day(-5) });
    await ran();
    const reversal = await room.reverse(wrong, 'manager', { issue_date: day(-2) });
    expect(reversal.code, reversal.message).toBeUndefined();
    await run();
    expect([await room.worth(back, day(-3)), await room.worth(back, T), await room.worth(reversal.id, T)]).toEqual([30, 40, 20]);
    expect(await value('LEG')).toEqual([20, 60, false]);
  });

  it('after an update: what an earlier version valued at the average of the day is put right by the next run, once', async () => {
    const order = await released();
    await receive(day(-9), 'LEG', 10, 2);
    await receive(day(-9), 'SCREW', 10, 1);
    await room.issued(order, [{ item: 'LEG', quantity: 5 }], { date: day(-9) });
    await receive(day(-7), 'LEG', 5, 6); // 40.00 for 10
    const back = await room.returned(order, [{ item: 'LEG', quantity: 5 }], { date: day(-7) });
    const sold = await room.stock.issue('MAIN', [{ item: 'LEG', quantity: 3 }], { date: day(-4) });
    await run();
    const right = await averages();
    expect([await room.worth(back, T), await room.worth(sold.id, T), await value('LEG')]).toEqual([10, -10, [12, 40, false]]);

    // Valued again well after all of it was posted, so that nothing of it is new.
    await room.earlier(60);
    await run();
    // As it was: the return at 4.00 a piece, and what was issued since too.
    for (const [document, more] of [[back, 10], [sold.id, -2]] as const) {
      const [{ id, amount }] = await room.rows('erp_value_ledger', { source_record: document, kind: 'average' });
      await room.write('erp_value_ledger', { id, amount: Number(amount) + more });
    }
    for (const [, { id, item }] of await room.itemCosts()) await room.write('erp_item_cost', { id, orders_counted: null, ...(room.codeOf(item) === 'LEG' && { value: 48 }) });
    await room.earlier(60);
    const through = async () => new Map([...(await room.itemCosts())].map(([code, { valued_through }]) => [code, Number(new Date(valued_through))]));
    const before = await through();
    await run();
    expect([await averages(), await value('LEG')]).toEqual([right, [12, 40, false]]);
    const after = await through();
    expect([after.get('LEG')! > before.get('LEG')!, after.get('SCREW')]).toEqual([true, before.get('SCREW')]);
    expect([...(await room.itemCosts()).values()].map(({ orders_counted }) => Boolean(orders_counted))).toEqual([true, true]);
    await room.earlier(60);
    const quiet = await through();
    await run();
    expect(await through()).toEqual(quiet);
  });
});
